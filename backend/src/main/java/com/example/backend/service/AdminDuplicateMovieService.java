package com.example.backend.service;

import com.example.backend.config.MediaProperties;
import com.example.backend.dto.AdminJobResponse;
import com.example.backend.dto.DuplicateScanRequest;
import com.example.backend.dto.DuplicateScanResultResponse;
import com.example.backend.dto.DuplicateScanResultResponse.DuplicateGroup;
import com.example.backend.dto.DuplicateScanResultResponse.DuplicateMovieItem;
import com.example.backend.dto.DuplicateTrashRequest;
import com.example.backend.dto.DuplicateTrashResponse;
import com.example.backend.entity.MovieInfo;
import com.example.backend.entity.MovieStats;
import com.example.backend.exception.ConflictException;
import com.example.backend.exception.InvalidRangeException;
import com.example.backend.exception.ResourceNotFoundException;
import com.example.backend.repository.MovieInfoRepository;
import com.example.backend.repository.MovieStatsRepository;
import com.example.backend.service.AdminJobService.JobContext;
import java.awt.Graphics2D;
import java.awt.RenderingHints;
import java.awt.image.BufferedImage;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.time.Clock;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicReference;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import javax.imageio.ImageIO;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class AdminDuplicateMovieService {

    private static final Logger LOG = LoggerFactory.getLogger(AdminDuplicateMovieService.class);
    private static final ZoneId TOKYO = ZoneId.of("Asia/Tokyo");
    private static final String TRASH_DIR_NAME = "_TRASH";
    private static final int HASH_WIDTH = 17;
    private static final int HASH_HEIGHT = 16;
    private static final int HASH_BITS = 256;
    private static final int MIN_POPCOUNT = 12;
    private static final int MAX_POPCOUNT = HASH_BITS - MIN_POPCOUNT;
    private static final Pattern FC2_CODE_PATTERN =
            Pattern.compile("(?i)FC2[-_\\s]*PPV[-_\\s]*(\\d{5,7})");
    private static final Pattern PRODUCT_CODE_PATTERN =
            Pattern.compile("(?i)(?:^|[^A-Z0-9])([A-Z]{2,6})-(\\d{2,6})(?:[^A-Z0-9]|$)");
    private static final Pattern BRACKET_TAG_PATTERN = Pattern.compile("[【\\[(][^】\\])]*[】\\])]");
    private static final Set<String> IGNORED_CODE_PREFIXES =
            Set.of("MP", "MPEG", "XVID", "DIVX", "HEVC", "AVC", "AAC", "HD", "SD", "DVD", "BD");

    private final AdminJobService adminJobService;
    private final MovieInfoRepository movieInfoRepository;
    private final MovieStatsRepository movieStatsRepository;
    private final MovieStreamService movieStreamService;
    private final ThumbnailFailureService thumbnailFailureService;
    private final MediaProperties mediaProperties;
    private final Clock clock;
    private final ConcurrentHashMap<String, CachedDHash> dHashCache = new ConcurrentHashMap<>();
    private final AtomicReference<DuplicateScanResultResponse> latestResult =
            new AtomicReference<>();

    public AdminDuplicateMovieService(
            AdminJobService adminJobService,
            MovieInfoRepository movieInfoRepository,
            MovieStatsRepository movieStatsRepository,
            MovieStreamService movieStreamService,
            ThumbnailFailureService thumbnailFailureService,
            MediaProperties mediaProperties,
            Clock clock) {
        this.adminJobService = adminJobService;
        this.movieInfoRepository = movieInfoRepository;
        this.movieStatsRepository = movieStatsRepository;
        this.movieStreamService = movieStreamService;
        this.thumbnailFailureService = thumbnailFailureService;
        this.mediaProperties = mediaProperties;
        this.clock = clock;
    }

    public DuplicateScanResultResponse getLatestResult() {
        DuplicateScanResultResponse existing = latestResult.get();
        if (existing != null) {
            return existing;
        }
        return new DuplicateScanResultResponse(null, null, 0, 0, 0, 0, List.of());
    }

    public AdminJobResponse startDuplicateScanJob(DuplicateScanRequest request) {
        NormalizedScanParams params = normalizeParams(request);
        String title = "重複動画スキャン (" + params.modeLabel() + ")";
        return adminJobService.submit(
                "movies-duplicate-scan", title, ctx -> runDuplicateScan(ctx, params));
    }

    @Transactional
    public DuplicateTrashResponse trashDuplicateMovie(DuplicateTrashRequest request) {
        Long targetId = request.targetMovieId();
        Long mergeIntoId = request.mergeIntoMovieId();
        if (mergeIntoId != null && mergeIntoId.equals(targetId)) {
            throw new InvalidRangeException("引き継ぎ先に削除対象と同じ動画は指定できません。");
        }

        MovieInfo target =
                movieInfoRepository
                        .findById(targetId)
                        .orElseThrow(
                                () ->
                                        new ResourceNotFoundException(
                                                "削除対象の動画が見つかりません。id=" + targetId));

        MovieInfo keepTarget = null;
        if (mergeIntoId != null) {
            keepTarget =
                    movieInfoRepository
                            .findById(mergeIntoId)
                            .orElseThrow(
                                    () ->
                                            new ResourceNotFoundException(
                                                    "統計引き継ぎ先の動画が見つかりません。id=" + mergeIntoId));
        }

        // 1. Move real video file to volume's _TRASH directory first (before mutating DB)
        TrashMoveResult moveResult = moveVideoFileToTrash(target.getPath());

        // 2. Optionally merge stats into the kept movie
        boolean statsMerged = false;
        MovieStats mergedKeepStats = null;
        MovieStats targetStats = movieStatsRepository.findById(target.getUid()).orElse(null);
        if (keepTarget != null && targetStats != null) {
            MovieStats keepStats = movieStatsRepository.findById(keepTarget.getUid()).orElse(null);
            int targetAccess =
                    targetStats.getAccessCount() != null ? targetStats.getAccessCount() : 0;
            int targetFav =
                    targetStats.getFavoriteLevel() != null ? targetStats.getFavoriteLevel() : 0;
            if (keepStats == null) {
                keepStats =
                        new MovieStats(
                                keepTarget.getUid(),
                                targetAccess,
                                targetFav,
                                targetStats.getKeywords());
            } else {
                int keepAccess =
                        keepStats.getAccessCount() != null ? keepStats.getAccessCount() : 0;
                int keepFav =
                        keepStats.getFavoriteLevel() != null ? keepStats.getFavoriteLevel() : 0;
                keepStats.update(
                        keepAccess + targetAccess,
                        Math.max(keepFav, targetFav),
                        mergeKeywords(keepStats.getKeywords(), targetStats.getKeywords()));
            }
            mergedKeepStats = movieStatsRepository.save(keepStats);
            statsMerged = true;
        }

        // 3. Delete DB records (movie_stats + movieinfo)
        if (targetStats != null) {
            movieStatsRepository.deleteById(target.getUid());
        }
        movieInfoRepository.delete(target);

        // 4. Delete thumbnail file best-effort & remove any failure record
        boolean thumbDeleted = deleteThumbnailQuietly(target.getUid());
        dHashCache.remove(target.getUid());
        thumbnailFailureService.removeFailure(target.getUid());

        // 5. Update cached duplicate scan result immediately
        updateLatestResultAfterTrash(targetId, mergeIntoId, mergedKeepStats);

        return new DuplicateTrashResponse(
                targetId,
                target.getUid(),
                moveResult.action(),
                moveResult.trashedPath(),
                thumbDeleted,
                statsMerged,
                mergeIntoId);
    }

    private TrashMoveResult moveVideoFileToTrash(String rawPath) {
        if (rawPath == null || rawPath.isBlank()) {
            return new TrashMoveResult("NOT_FOUND", null);
        }
        Path localFile;
        try {
            localFile = movieStreamService.resolveLocalPath(rawPath);
        } catch (ResourceNotFoundException ex) {
            return new TrashMoveResult("NOT_FOUND", null);
        }
        if (!Files.exists(localFile)) {
            return new TrashMoveResult("NOT_FOUND", null);
        }

        Path trashDir = resolveTrashDirForVideo(rawPath, localFile);
        try {
            Files.createDirectories(trashDir);
            String fileName = localFile.getFileName().toString();
            Path dest = trashDir.resolve(fileName);
            if (Files.exists(dest)) {
                String stamp =
                        DateTimeFormatter.ofPattern("yyyyMMddHHmmss")
                                .withZone(TOKYO)
                                .format(clock.instant());
                int dot = fileName.lastIndexOf('.');
                String renamed =
                        dot > 0
                                ? fileName.substring(0, dot) + "_" + stamp + fileName.substring(dot)
                                : fileName + "_" + stamp;
                dest = trashDir.resolve(renamed);
            }
            try {
                Files.move(localFile, dest, StandardCopyOption.REPLACE_EXISTING);
            } catch (IOException moveEx) {
                Files.copy(localFile, dest, StandardCopyOption.REPLACE_EXISTING);
                Files.delete(localFile);
            }
            return new TrashMoveResult("MOVED_TO_TRASH", dest.toString());
        } catch (IOException ex) {
            LOG.warn("Failed to move video to _TRASH: {}", ex.getMessage());
            throw new ConflictException(
                    "動画ファイルを _TRASH フォルダへ退避できませんでした（読み取り専用または権限不足の可能性があります）。"
                            + "本番サーバーから実行するか共有フォルダの書き込み権限を確認してください。");
        }
    }

    private Path resolveTrashDirForVideo(String rawPath, Path localFile) {
        String normalizedInput = rawPath.trim().replace('\\', '/').toLowerCase(Locale.ROOT);
        for (MediaProperties.PathMapping mapping : mediaProperties.getPathMappings()) {
            if (mapping.uncPrefix() == null
                    || mapping.uncPrefix().isBlank()
                    || mapping.localDir() == null
                    || mapping.localDir().isBlank()) {
                continue;
            }
            String prefix = mapping.uncPrefix().trim().replace('\\', '/');
            while (prefix.endsWith("/")) {
                prefix = prefix.substring(0, prefix.length() - 1);
            }
            if (normalizedInput.startsWith(prefix.toLowerCase(Locale.ROOT) + "/")) {
                Path volumeRoot = Path.of(mapping.localDir().trim()).toAbsolutePath().normalize();
                return volumeRoot.resolve(TRASH_DIR_NAME);
            }
        }
        Path parent = localFile.getParent();
        return parent != null ? parent.resolve(TRASH_DIR_NAME) : Path.of(TRASH_DIR_NAME);
    }

    private boolean deleteThumbnailQuietly(String uid) {
        Path thumbsDir = resolveThumbsDirQuietly();
        if (thumbsDir == null || !Files.isDirectory(thumbsDir)) {
            return false;
        }
        Path thumbFile = thumbsDir.resolve(uid + ".jpg").normalize();
        if (!thumbFile.startsWith(thumbsDir)) {
            return false;
        }
        try {
            return Files.deleteIfExists(thumbFile);
        } catch (IOException ex) {
            LOG.debug("Failed to delete thumbnail for uid={}: {}", uid, ex.getMessage());
            return false;
        }
    }

    private void updateLatestResultAfterTrash(
            Long deletedId, Long keptId, MovieStats updatedKeepStats) {
        latestResult.updateAndGet(
                current -> {
                    if (current == null || current.groups().isEmpty()) {
                        return current;
                    }
                    List<DuplicateGroup> updatedGroups = new ArrayList<>();
                    for (DuplicateGroup group : current.groups()) {
                        List<DuplicateMovieItem> nextMovies = new ArrayList<>();
                        for (DuplicateMovieItem item : group.movies()) {
                            if (deletedId.equals(item.id())) {
                                continue;
                            }
                            if (keptId != null
                                    && keptId.equals(item.id())
                                    && updatedKeepStats != null) {
                                nextMovies.add(
                                        new DuplicateMovieItem(
                                                item.id(),
                                                item.uid(),
                                                item.title(),
                                                item.path(),
                                                item.extension(),
                                                item.mosaicRemoval(),
                                                item.duration(),
                                                item.createdate(),
                                                updatedKeepStats.getAccessCount() != null
                                                        ? updatedKeepStats.getAccessCount()
                                                        : item.accessCount(),
                                                updatedKeepStats.getFavoriteLevel() != null
                                                        ? updatedKeepStats.getFavoriteLevel()
                                                        : item.favoriteLevel(),
                                                updatedKeepStats.getKeywords(),
                                                item.fileSizeBytes(),
                                                item.hasThumbnail()));
                            } else {
                                nextMovies.add(item);
                            }
                        }
                        if (nextMovies.size() >= 2) {
                            updatedGroups.add(
                                    new DuplicateGroup(
                                            group.groupKey(),
                                            group.reasonLabel(),
                                            group.similarityPercent(),
                                            nextMovies));
                        }
                    }
                    int removedCount = current.groups().size() - updatedGroups.size();
                    return new DuplicateScanResultResponse(
                            current.mode(),
                            current.scannedAt(),
                            Math.max(0, current.totalMoviesScanned() - 1),
                            current.hashedThumbnailCount(),
                            Math.max(0, current.totalGroupCount() - removedCount),
                            updatedGroups.size(),
                            updatedGroups);
                });
    }

    static String mergeKeywords(String keepKeywords, String targetKeywords) {
        Set<String> tokens = new LinkedHashSet<>();
        addKeywordTokens(tokens, keepKeywords);
        addKeywordTokens(tokens, targetKeywords);
        return tokens.isEmpty() ? null : String.join(",", tokens);
    }

    private static void addKeywordTokens(Set<String> tokens, String raw) {
        if (raw == null || raw.isBlank()) {
            return;
        }
        for (String part : raw.split("[,、]")) {
            String trimmed = part.trim();
            if (!trimmed.isEmpty()) {
                tokens.add(trimmed);
            }
        }
    }

    private Map<String, Object> runDuplicateScan(JobContext ctx, NormalizedScanParams params) {
        ctx.log("動画レコードを読み込んでいます...");
        List<MovieInfo> allMovies = movieInfoRepository.findAll();
        Map<String, MovieStats> statsByUid = new HashMap<>();
        for (MovieStats stats : movieStatsRepository.findAll()) {
            statsByUid.put(stats.getUid(), stats);
        }

        Path thumbsDir = resolveThumbsDirQuietly();
        boolean thumbsAccessible = thumbsDir != null && Files.isDirectory(thumbsDir);
        ctx.log(
                "読み込み完了: 動画 "
                        + allMovies.size()
                        + " 件（サムネイルフォルダ: "
                        + (thumbsAccessible ? "接続OK" : "未接続")
                        + "）");

        if (("duration-thumbnail".equals(params.mode()) || "thumbnail-all".equals(params.mode()))
                && !thumbsAccessible) {
            throw new IllegalStateException(
                    "サムネイルフォルダにアクセスできないため画像類似スキャンを実行できません: " + mediaProperties.getThumbnailsDir());
        }

        List<GroupCandidate> rawGroups;
        int hashedCount = 0;

        switch (params.mode()) {
            case "code-title" -> rawGroups = findByCodeOrTitle(allMovies, params, ctx);
            case "duration-only" -> rawGroups = findByDurationOnly(allMovies, params, ctx);
            case "thumbnail-all" -> {
                Map<String, long[]> hashes = computeHashesForMovies(allMovies, thumbsDir, ctx);
                hashedCount = hashes.size();
                rawGroups = findByThumbnailAll(allMovies, hashes, params, ctx);
            }
            default -> {
                DurationThumbResult res =
                        findByDurationAndThumbnail(allMovies, thumbsDir, params, ctx);
                hashedCount = res.hashedCount();
                rawGroups = res.groups();
            }
        }

        if (ctx.isCancelled()) {
            return Map.of("cancelled", true);
        }

        rawGroups.sort(
                Comparator.comparingInt(
                                (GroupCandidate g) ->
                                        g.similarityPercent() != null ? g.similarityPercent() : 0)
                        .reversed()
                        .thenComparingInt(g -> -g.movies().size()));

        int totalGroupCount = rawGroups.size();
        List<GroupCandidate> limited =
                rawGroups.subList(0, Math.min(params.maxGroups(), rawGroups.size()));

        List<DuplicateGroup> builtGroups = new ArrayList<>(limited.size());
        for (GroupCandidate candidate : limited) {
            List<DuplicateMovieItem> items = new ArrayList<>(candidate.movies().size());
            for (MovieInfo movie : candidate.movies()) {
                items.add(toMovieItem(movie, statsByUid.get(movie.getUid()), thumbsDir));
            }
            items.sort(
                    Comparator.comparingInt(DuplicateMovieItem::accessCount)
                            .reversed()
                            .thenComparing(
                                    DuplicateMovieItem::id,
                                    Comparator.nullsLast(Comparator.naturalOrder())));
            builtGroups.add(
                    new DuplicateGroup(
                            candidate.groupKey(),
                            candidate.reasonLabel(),
                            candidate.similarityPercent(),
                            items));
        }

        DuplicateScanResultResponse response =
                new DuplicateScanResultResponse(
                        params.mode(),
                        clock.instant(),
                        allMovies.size(),
                        hashedCount,
                        totalGroupCount,
                        builtGroups.size(),
                        builtGroups);
        latestResult.set(response);

        ctx.log("重複スキャン完了: " + totalGroupCount + " グループ検出（上位 " + builtGroups.size() + " グループを表示）");

        Map<String, Object> summary = new LinkedHashMap<>();
        summary.put("mode", params.mode());
        summary.put("totalMoviesScanned", allMovies.size());
        summary.put("hashedThumbnailCount", hashedCount);
        summary.put("totalGroupCount", totalGroupCount);
        summary.put("returnedGroupCount", builtGroups.size());
        return summary;
    }

    private List<GroupCandidate> findByCodeOrTitle(
            List<MovieInfo> movies, NormalizedScanParams params, JobContext ctx) {
        ctx.setTotal(movies.size());
        Map<String, List<MovieInfo>> byKey = new LinkedHashMap<>();
        Map<String, String> labelByKey = new HashMap<>();

        int processed = 0;
        for (MovieInfo movie : movies) {
            if (ctx.isCancelled()) {
                break;
            }
            String code = extractProductCode(movie.getTitle());
            String key;
            String label;
            if (code != null) {
                key = "code:" + code;
                label = "品番一致: " + code;
            } else {
                String norm = normalizeTitleForMatch(movie.getTitle());
                if (norm != null) {
                    key = "title:" + norm;
                    label = "タイトル一致";
                } else {
                    ctx.setProcessed(++processed);
                    continue;
                }
            }
            byKey.computeIfAbsent(key, k -> new ArrayList<>()).add(movie);
            labelByKey.putIfAbsent(key, label);
            ctx.setProcessed(++processed);
        }

        List<GroupCandidate> groups = new ArrayList<>();
        for (Map.Entry<String, List<MovieInfo>> entry : byKey.entrySet()) {
            List<MovieInfo> group = entry.getValue();
            if (group.size() < 2) {
                continue;
            }
            if (params.excludeMosaicPairs() && isOnlyMosaicVsNormalPair(group)) {
                continue;
            }
            groups.add(
                    new GroupCandidate(
                            entry.getKey(), labelByKey.get(entry.getKey()), null, group));
        }
        return groups;
    }

    private List<GroupCandidate> findByDurationOnly(
            List<MovieInfo> movies, NormalizedScanParams params, JobContext ctx) {
        List<MovieInfo> eligible =
                movies.stream()
                        .filter(
                                m ->
                                        m.getDuration() != null
                                                && m.getDuration() >= params.minDurationSec())
                        .sorted(Comparator.comparingInt(MovieInfo::getDuration))
                        .toList();

        ctx.setTotal(eligible.size());
        UnionFind uf = new UnionFind(eligible.size());
        int tol = params.durationToleranceSec();

        for (int i = 0; i < eligible.size(); i++) {
            if (ctx.isCancelled()) {
                break;
            }
            int durI = eligible.get(i).getDuration();
            for (int j = i + 1; j < eligible.size(); j++) {
                int durJ = eligible.get(j).getDuration();
                if (durJ - durI > tol) {
                    break;
                }
                if (params.excludeMosaicPairs()
                        && isMosaicDifferencePair(eligible.get(i), eligible.get(j))) {
                    continue;
                }
                uf.union(i, j);
            }
            ctx.setProcessed(i + 1);
        }

        Map<Integer, List<MovieInfo>> clusters = collectClusters(eligible, uf);
        List<GroupCandidate> groups = new ArrayList<>();
        for (Map.Entry<Integer, List<MovieInfo>> entry : clusters.entrySet()) {
            List<MovieInfo> cluster = entry.getValue();
            if (cluster.size() < 2) {
                continue;
            }
            int minDur = cluster.stream().mapToInt(MovieInfo::getDuration).min().orElse(0);
            int maxDur = cluster.stream().mapToInt(MovieInfo::getDuration).max().orElse(0);
            String label =
                    minDur == maxDur
                            ? "再生時間一致 (" + formatDuration(minDur) + ")"
                            : "再生時間近接 ("
                                    + formatDuration(minDur)
                                    + "〜"
                                    + formatDuration(maxDur)
                                    + ")";
            groups.add(new GroupCandidate("dur:" + entry.getKey(), label, null, cluster));
        }
        return groups;
    }

    private DurationThumbResult findByDurationAndThumbnail(
            List<MovieInfo> movies, Path thumbsDir, NormalizedScanParams params, JobContext ctx) {
        List<MovieInfo> eligible =
                movies.stream()
                        .filter(
                                m ->
                                        m.getDuration() != null
                                                && m.getDuration() >= params.minDurationSec())
                        .sorted(Comparator.comparingInt(MovieInfo::getDuration))
                        .toList();

        int tol = params.durationToleranceSec();
        List<int[]> candidatePairs = new ArrayList<>();
        Set<Integer> neededIndices = new java.util.HashSet<>();

        for (int i = 0; i < eligible.size(); i++) {
            int durI = eligible.get(i).getDuration();
            for (int j = i + 1; j < eligible.size(); j++) {
                int durJ = eligible.get(j).getDuration();
                if (durJ - durI > tol) {
                    break;
                }
                if (params.excludeMosaicPairs()
                        && isMosaicDifferencePair(eligible.get(i), eligible.get(j))) {
                    continue;
                }
                candidatePairs.add(new int[] {i, j});
                neededIndices.add(i);
                neededIndices.add(j);
            }
        }

        ctx.log(
                "再生時間近接（±"
                        + tol
                        + "秒）候補: "
                        + candidatePairs.size()
                        + " ペア / 対象サムネイル "
                        + neededIndices.size()
                        + " 件");

        List<MovieInfo> toHash = neededIndices.stream().map(eligible::get).toList();
        Map<String, long[]> hashes = computeHashesForMovies(toHash, thumbsDir, ctx);
        if (ctx.isCancelled()) {
            return new DurationThumbResult(hashes.size(), List.of());
        }

        UnionFind uf = new UnionFind(eligible.size());
        Map<Integer, Integer> bestSimByRoot = new HashMap<>();
        int threshold = params.minSimilarityPercent();

        for (int[] pair : candidatePairs) {
            if (ctx.isCancelled()) {
                break;
            }
            long[] h1 = hashes.get(eligible.get(pair[0]).getUid());
            long[] h2 = hashes.get(eligible.get(pair[1]).getUid());
            if (h1 == null || h2 == null) {
                continue;
            }
            int sim = computeSimilarityPercent(h1, h2);
            if (sim >= threshold) {
                uf.union(pair[0], pair[1]);
                int root = uf.find(pair[0]);
                bestSimByRoot.merge(root, sim, Math::max);
            }
        }

        Map<Integer, List<MovieInfo>> clusters = collectClusters(eligible, uf);
        List<GroupCandidate> groups = new ArrayList<>();
        for (Map.Entry<Integer, List<MovieInfo>> entry : clusters.entrySet()) {
            List<MovieInfo> cluster = entry.getValue();
            if (cluster.size() < 2) {
                continue;
            }
            int bestSim = 0;
            for (int idx = 0; idx < eligible.size(); idx++) {
                if (uf.find(idx) == entry.getKey()) {
                    Integer s = bestSimByRoot.get(idx);
                    if (s != null && s > bestSim) {
                        bestSim = s;
                    }
                }
            }
            if (bestSim == 0) {
                bestSim = bestSimByRoot.getOrDefault(entry.getKey(), threshold);
            }
            int sampleDur = cluster.get(0).getDuration();
            String label = "再生時間＋サムネイル類似 " + bestSim + "% (" + formatDuration(sampleDur) + ")";
            groups.add(new GroupCandidate("dt:" + entry.getKey(), label, bestSim, cluster));
        }
        return new DurationThumbResult(hashes.size(), groups);
    }

    private List<GroupCandidate> findByThumbnailAll(
            List<MovieInfo> movies,
            Map<String, long[]> hashes,
            NormalizedScanParams params,
            JobContext ctx) {
        List<MovieInfo> hashedMovies = new ArrayList<>();
        List<long[]> hashList = new ArrayList<>();
        for (MovieInfo movie : movies) {
            long[] h = hashes.get(movie.getUid());
            if (h != null) {
                hashedMovies.add(movie);
                hashList.add(h);
            }
        }

        int n = hashedMovies.size();
        ctx.log("全サムネイル比較を開始します（対象 " + n + " 件）...");
        ctx.setTotal(n);
        ctx.setProcessed(0);

        int maxDistance =
                (int) Math.floor(HASH_BITS * (100 - params.minSimilarityPercent()) / 100.0);
        UnionFind uf = new UnionFind(n);
        Map<Integer, Integer> bestSimByIndex = new HashMap<>();

        for (int i = 0; i < n; i++) {
            if (ctx.isCancelled()) {
                break;
            }
            long[] hi = hashList.get(i);
            long hi0 = hi[0];
            long hi1 = hi[1];
            long hi2 = hi[2];
            long hi3 = hi[3];
            MovieInfo movieI = hashedMovies.get(i);

            for (int j = i + 1; j < n; j++) {
                long[] hj = hashList.get(j);
                int dist =
                        Long.bitCount(hi0 ^ hj[0])
                                + Long.bitCount(hi1 ^ hj[1])
                                + Long.bitCount(hi2 ^ hj[2])
                                + Long.bitCount(hi3 ^ hj[3]);
                if (dist <= maxDistance) {
                    MovieInfo movieJ = hashedMovies.get(j);
                    if (params.excludeMosaicPairs() && isMosaicDifferencePair(movieI, movieJ)) {
                        continue;
                    }
                    int sim = (int) Math.round((HASH_BITS - dist) * 100.0 / HASH_BITS);
                    uf.union(i, j);
                    bestSimByIndex.merge(i, sim, Math::max);
                    bestSimByIndex.merge(j, sim, Math::max);
                }
            }
            if ((i + 1) % 250 == 0 || i + 1 == n) {
                ctx.setProcessed(i + 1);
            }
        }

        Map<Integer, List<Integer>> indexClusters = new LinkedHashMap<>();
        for (int i = 0; i < n; i++) {
            int root = uf.find(i);
            indexClusters.computeIfAbsent(root, k -> new ArrayList<>()).add(i);
        }

        List<GroupCandidate> groups = new ArrayList<>();
        for (Map.Entry<Integer, List<Integer>> entry : indexClusters.entrySet()) {
            List<Integer> indices = entry.getValue();
            if (indices.size() < 2) {
                continue;
            }
            int bestSim = 0;
            List<MovieInfo> clusterMovies = new ArrayList<>(indices.size());
            for (int idx : indices) {
                clusterMovies.add(hashedMovies.get(idx));
                bestSim = Math.max(bestSim, bestSimByIndex.getOrDefault(idx, 0));
            }
            groups.add(
                    new GroupCandidate(
                            "thumb:" + entry.getKey(),
                            "サムネイル類似 " + bestSim + "%",
                            bestSim,
                            clusterMovies));
        }
        return groups;
    }

    private Map<String, long[]> computeHashesForMovies(
            List<MovieInfo> movies, Path thumbsDir, JobContext ctx) {
        ctx.setTotal(movies.size());
        ctx.setProcessed(0);
        Map<String, long[]> hashes = new HashMap<>();
        int processed = 0;
        int cacheHits = 0;

        for (MovieInfo movie : movies) {
            if (ctx.isCancelled()) {
                break;
            }
            Path thumbFile = thumbsDir.resolve(movie.getUid() + ".jpg");
            if (Files.isRegularFile(thumbFile)) {
                long mtime = safeModifiedMillis(thumbFile);
                CachedDHash cached = dHashCache.get(movie.getUid());
                if (cached != null && cached.lastModifiedMillis() == mtime) {
                    if (cached.hash() != null) {
                        hashes.put(movie.getUid(), cached.hash());
                    }
                    cacheHits++;
                } else {
                    long[] computed = computeThumbnailDHash(thumbFile);
                    dHashCache.put(movie.getUid(), new CachedDHash(mtime, computed));
                    if (computed != null) {
                        hashes.put(movie.getUid(), computed);
                    }
                }
            }
            processed++;
            if (processed % 200 == 0 || processed == movies.size()) {
                ctx.setProcessed(processed);
                if (processed % 1000 == 0 || processed == movies.size()) {
                    ctx.log(
                            "サムネイル解析進捗: "
                                    + processed
                                    + " / "
                                    + movies.size()
                                    + " 件（有効ハッシュ "
                                    + hashes.size()
                                    + " 件 / キャッシュ "
                                    + cacheHits
                                    + " 件）");
                }
            }
        }
        return hashes;
    }

    long[] computeThumbnailDHash(Path thumbFile) {
        try {
            BufferedImage source = ImageIO.read(thumbFile.toFile());
            if (source == null || source.getWidth() <= 0 || source.getHeight() <= 0) {
                return null;
            }
            return computeDHashFromImage(source);
        } catch (Exception ex) {
            LOG.debug("Failed to hash thumbnail {}: {}", thumbFile.getFileName(), ex.getMessage());
            return null;
        }
    }

    static long[] computeDHashFromImage(BufferedImage source) {
        BufferedImage gray =
                new BufferedImage(HASH_WIDTH, HASH_HEIGHT, BufferedImage.TYPE_BYTE_GRAY);
        Graphics2D g2d = gray.createGraphics();
        try {
            g2d.setRenderingHint(
                    RenderingHints.KEY_INTERPOLATION, RenderingHints.VALUE_INTERPOLATION_BILINEAR);
            g2d.drawImage(source, 0, 0, HASH_WIDTH, HASH_HEIGHT, null);
        } finally {
            g2d.dispose();
        }

        long[] hash = new long[4];
        int bitIdx = 0;
        int activeBits = 0;
        for (int y = 0; y < HASH_HEIGHT; y++) {
            for (int x = 0; x < HASH_WIDTH - 1; x++) {
                int left = gray.getRaster().getSample(x, y, 0);
                int right = gray.getRaster().getSample(x + 1, y, 0);
                if (left > right) {
                    hash[bitIdx / 64] |= (1L << (bitIdx % 64));
                    activeBits++;
                }
                bitIdx++;
            }
        }
        // Reject blank / uniform thumbnails so broken black images never false-match each other
        if (activeBits < MIN_POPCOUNT || activeBits > MAX_POPCOUNT) {
            return null;
        }
        return hash;
    }

    static int computeSimilarityPercent(long[] h1, long[] h2) {
        int dist =
                Long.bitCount(h1[0] ^ h2[0])
                        + Long.bitCount(h1[1] ^ h2[1])
                        + Long.bitCount(h1[2] ^ h2[2])
                        + Long.bitCount(h1[3] ^ h2[3]);
        return (int) Math.round((HASH_BITS - dist) * 100.0 / HASH_BITS);
    }

    static String extractProductCode(String title) {
        if (title == null || title.isBlank()) {
            return null;
        }
        Matcher fc2 = FC2_CODE_PATTERN.matcher(title);
        if (fc2.find()) {
            return "FC2-PPV-" + fc2.group(1);
        }
        Matcher m = PRODUCT_CODE_PATTERN.matcher(title);
        while (m.find()) {
            String prefix = m.group(1).toUpperCase(Locale.ROOT);
            if (!IGNORED_CODE_PREFIXES.contains(prefix)) {
                return prefix + "-" + m.group(2);
            }
        }
        return null;
    }

    static String normalizeTitleForMatch(String title) {
        if (title == null || title.isBlank()) {
            return null;
        }
        String work = title.trim();
        int dot = work.lastIndexOf('.');
        if (dot > 0 && dot >= work.length() - 5) {
            work = work.substring(0, dot);
        }
        work = BRACKET_TAG_PATTERN.matcher(work).replaceAll(" ");
        work = work.toLowerCase(Locale.ROOT).replaceAll("[\\s_\\-]+", "");
        return work.length() >= 8 ? work : null;
    }

    private boolean isMosaicRemoval(MovieInfo movie) {
        return (movie.getPath() != null && movie.getPath().contains("モザイク破壊"))
                || (movie.getTitle() != null && movie.getTitle().contains("モザイク破壊"));
    }

    private boolean isMosaicDifferencePair(MovieInfo a, MovieInfo b) {
        return isMosaicRemoval(a) != isMosaicRemoval(b);
    }

    private boolean isOnlyMosaicVsNormalPair(List<MovieInfo> group) {
        return group.size() == 2 && isMosaicDifferencePair(group.get(0), group.get(1));
    }

    private DuplicateMovieItem toMovieItem(MovieInfo movie, MovieStats stats, Path thumbsDir) {
        String ext = extractExtension(movie.getPath() != null ? movie.getPath() : movie.getTitle());
        Long fileSize = resolveFileSizeQuietly(movie.getPath());
        boolean hasThumb =
                thumbsDir != null
                        && Files.isRegularFile(thumbsDir.resolve(movie.getUid() + ".jpg"));
        return new DuplicateMovieItem(
                movie.getId(),
                movie.getUid(),
                movie.getTitle(),
                movie.getPath(),
                ext,
                isMosaicRemoval(movie),
                movie.getDuration(),
                movie.getCreatedate(),
                stats != null && stats.getAccessCount() != null ? stats.getAccessCount() : 0,
                stats != null && stats.getFavoriteLevel() != null ? stats.getFavoriteLevel() : 0,
                stats != null ? stats.getKeywords() : null,
                fileSize,
                hasThumb);
    }

    private Long resolveFileSizeQuietly(String uncPath) {
        if (uncPath == null || uncPath.isBlank()) {
            return null;
        }
        try {
            Path local = movieStreamService.resolveLocalPath(uncPath);
            if (Files.isRegularFile(local)) {
                return Files.size(local);
            }
        } catch (RuntimeException | IOException ignored) {
            // ignore inaccessible file
        }
        return null;
    }

    private Path resolveThumbsDirQuietly() {
        String raw = mediaProperties.getThumbnailsDir();
        if (raw == null || raw.isBlank()) {
            return null;
        }
        try {
            return movieStreamService.resolvePathWithMapping(raw);
        } catch (RuntimeException ex) {
            return null;
        }
    }

    private long safeModifiedMillis(Path path) {
        try {
            return Files.getLastModifiedTime(path).toMillis();
        } catch (IOException ex) {
            return 0L;
        }
    }

    private String extractExtension(String text) {
        if (text == null) {
            return "";
        }
        int dot = text.lastIndexOf('.');
        if (dot < 0 || dot == text.length() - 1) {
            return "";
        }
        String ext = text.substring(dot + 1).toLowerCase(Locale.ROOT);
        return ext.length() <= 5 ? ext : "";
    }

    private String formatDuration(int totalSeconds) {
        int h = totalSeconds / 3600;
        int m = (totalSeconds % 3600) / 60;
        int s = totalSeconds % 60;
        return String.format(Locale.ROOT, "%d:%02d:%02d", h, m, s);
    }

    private Map<Integer, List<MovieInfo>> collectClusters(List<MovieInfo> items, UnionFind uf) {
        Map<Integer, List<MovieInfo>> clusters = new LinkedHashMap<>();
        for (int i = 0; i < items.size(); i++) {
            int root = uf.find(i);
            clusters.computeIfAbsent(root, k -> new ArrayList<>()).add(items.get(i));
        }
        return clusters;
    }

    NormalizedScanParams normalizeParams(DuplicateScanRequest req) {
        String mode =
                (req == null || req.mode() == null || req.mode().isBlank())
                        ? "duration-thumbnail"
                        : req.mode().trim();
        int tol =
                (req != null && req.durationToleranceSec() != null)
                        ? req.durationToleranceSec()
                        : 3;
        int defaultSim = "thumbnail-all".equals(mode) ? 90 : 84;
        int sim =
                (req != null && req.minSimilarityPercent() != null)
                        ? req.minSimilarityPercent()
                        : defaultSim;
        int minDur = (req != null && req.minDurationSec() != null) ? req.minDurationSec() : 60;
        boolean excludeMosaic = req != null && Boolean.TRUE.equals(req.excludeMosaicPairs());
        int maxGroups = (req != null && req.maxGroups() != null) ? req.maxGroups() : 200;
        return new NormalizedScanParams(mode, tol, sim, minDur, excludeMosaic, maxGroups);
    }

    record NormalizedScanParams(
            String mode,
            int durationToleranceSec,
            int minSimilarityPercent,
            int minDurationSec,
            boolean excludeMosaicPairs,
            int maxGroups) {
        String modeLabel() {
            return switch (mode) {
                case "thumbnail-all" -> "サムネイル全件類似";
                case "code-title" -> "品番・タイトル一致";
                case "duration-only" -> "再生時間一致";
                default -> "再生時間＋サムネイル類似";
            };
        }
    }

    private record CachedDHash(long lastModifiedMillis, long[] hash) {}

    private record GroupCandidate(
            String groupKey,
            String reasonLabel,
            Integer similarityPercent,
            List<MovieInfo> movies) {}

    private record DurationThumbResult(int hashedCount, List<GroupCandidate> groups) {}

    private record TrashMoveResult(String action, String trashedPath) {}

    private static final class UnionFind {
        private final int[] parent;

        UnionFind(int size) {
            this.parent = new int[size];
            for (int i = 0; i < size; i++) {
                this.parent[i] = i;
            }
        }

        int find(int x) {
            int root = x;
            while (parent[root] != root) {
                root = parent[root];
            }
            int curr = x;
            while (parent[curr] != root) {
                int next = parent[curr];
                parent[curr] = root;
                curr = next;
            }
            return root;
        }

        void union(int a, int b) {
            int ra = find(a);
            int rb = find(b);
            if (ra != rb) {
                parent[rb] = ra;
            }
        }
    }
}
