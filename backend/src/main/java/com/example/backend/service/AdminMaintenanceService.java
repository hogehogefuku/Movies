package com.example.backend.service;

import com.example.backend.config.MediaProperties;
import com.example.backend.dto.AdminJobResponse;
import com.example.backend.dto.AdminStatusResponse;
import com.example.backend.dto.MovieCleanupExecuteResponse;
import com.example.backend.dto.PictureRegisterJobRequest;
import com.example.backend.dto.ThumbnailDeleteOrphansResponse;
import com.example.backend.dto.ThumbnailDiffResponse;
import com.example.backend.dto.ThumbnailDiffResponse.MissingThumbnailItem;
import com.example.backend.dto.ThumbnailDiffResponse.OrphanedThumbnailItem;
import com.example.backend.entity.MovieInfo;
import com.example.backend.entity.MovieStats;
import com.example.backend.entity.PictureInfo;
import com.example.backend.entity.PictureStats;
import com.example.backend.exception.ConflictException;
import com.example.backend.exception.InvalidRangeException;
import com.example.backend.exception.ResourceNotFoundException;
import com.example.backend.repository.MovieInfoRepository;
import com.example.backend.repository.MovieStatsRepository;
import com.example.backend.repository.PictureInfoRepository;
import com.example.backend.repository.PictureStatsRepository;
import com.example.backend.service.AdminJobService.JobContext;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.Charset;
import java.nio.charset.StandardCharsets;
import java.nio.file.FileVisitResult;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.SimpleFileVisitor;
import java.nio.file.StandardCopyOption;
import java.nio.file.attribute.BasicFileAttributes;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.time.format.DateTimeParseException;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.Enumeration;
import java.util.HashMap;
import java.util.HashSet;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;
import java.util.stream.Stream;
import java.util.zip.ZipEntry;
import java.util.zip.ZipFile;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;

@Service
public class AdminMaintenanceService {

    private static final Logger LOG = LoggerFactory.getLogger(AdminMaintenanceService.class);
    private static final ZoneId TOKYO = ZoneId.of("Asia/Tokyo");
    private static final int PREVIEW_LIMIT = 200;
    private static final int CLEANUP_PREVIEW_LIMIT = 100;
    private static final int DELETE_BATCH_SIZE = 500;
    private static final Set<String> IMAGE_EXTENSIONS =
            Set.of("jpg", "jpeg", "png", "webp", "gif", "bmp");
    private static final Set<String> MOVIE_EXTENSIONS = Set.of("mp4", "avi", "m4v", "wmv");
    private static final Set<String> IGNORED_DIRS =
            Set.of("@eadir", "#recycle", ".git", "__pycache__", "__macosx", "_trash");
    private static final Set<String> IGNORED_FILES =
            Set.of("thumbs.db", "desktop.ini", ".ds_store");

    private final AdminJobService adminJobService;
    private final MovieInfoRepository movieInfoRepository;
    private final MovieStatsRepository movieStatsRepository;
    private final PictureInfoRepository pictureInfoRepository;
    private final PictureStatsRepository pictureStatsRepository;
    private final ThumbnailFailureService thumbnailFailureService;
    private final MovieStreamService movieStreamService;
    private final MediaProperties mediaProperties;
    private final TransactionTemplate transactionTemplate;
    private final Clock clock;
    private final AtomicReference<MovieCleanupSnapshot> lastCleanupSnapshot =
            new AtomicReference<>();

    public AdminMaintenanceService(
            AdminJobService adminJobService,
            MovieInfoRepository movieInfoRepository,
            MovieStatsRepository movieStatsRepository,
            PictureInfoRepository pictureInfoRepository,
            PictureStatsRepository pictureStatsRepository,
            ThumbnailFailureService thumbnailFailureService,
            MovieStreamService movieStreamService,
            MediaProperties mediaProperties,
            TransactionTemplate transactionTemplate,
            Clock clock) {
        this.adminJobService = adminJobService;
        this.movieInfoRepository = movieInfoRepository;
        this.movieStatsRepository = movieStatsRepository;
        this.pictureInfoRepository = pictureInfoRepository;
        this.pictureStatsRepository = pictureStatsRepository;
        this.thumbnailFailureService = thumbnailFailureService;
        this.movieStreamService = movieStreamService;
        this.mediaProperties = mediaProperties;
        this.transactionTemplate = transactionTemplate;
        this.clock = clock;
    }

    public AdminStatusResponse getStatus() {
        long movieCount = movieInfoRepository.count();
        long movieStatsCount = movieStatsRepository.count();
        long pictureCount = pictureInfoRepository.count();
        long pictureStatsCount = pictureStatsRepository.count();

        Path picturesRoot = resolvePathQuietly(mediaProperties.getPicturesRoot());
        boolean picturesAccessible = picturesRoot != null && Files.isDirectory(picturesRoot);
        int pendingZipCount = picturesAccessible ? listDirectZipFiles(picturesRoot).size() : 0;

        Path thumbnailsDir = resolvePathQuietly(mediaProperties.getThumbnailsDir());
        boolean thumbnailsAccessible = thumbnailsDir != null && Files.isDirectory(thumbnailsDir);
        long thumbnailCount =
                thumbnailsAccessible ? listDirectThumbnailFiles(thumbnailsDir).size() : 0L;

        return new AdminStatusResponse(
                movieCount,
                movieStatsCount,
                pictureCount,
                pictureStatsCount,
                thumbnailCount,
                pendingZipCount,
                isFfmpegAvailable(),
                picturesAccessible,
                thumbnailsAccessible);
    }

    public AdminJobResponse startPictureUnzipJob() {
        return adminJobService.submit("pictures-unzip", "静止画 ZIP 解凍", this::runPictureUnzip);
    }

    public AdminJobResponse startPictureRegisterJob(PictureRegisterJobRequest request) {
        NormalizedRegisterParams params = validateRegisterParams(request);
        String title = "静止画 DB 登録・同期 (" + params.mode() + (params.prune() ? " / prune" : "") + ")";
        return adminJobService.submit(
                "pictures-register", title, ctx -> runPictureRegister(ctx, params));
    }

    public AdminJobResponse startPictureUnzipAndRegisterJob() {
        NormalizedRegisterParams registerParams =
                new NormalizedRegisterParams("all", 1, null, false);
        return adminJobService.submit(
                "pictures-unzip-and-register",
                "静止画 ZIP 解凍 ＋ DB 登録",
                ctx -> {
                    Map<String, Object> unzipSummary = runPictureUnzip(ctx);
                    if (ctx.isCancelled()) {
                        return unzipSummary;
                    }
                    ctx.log("続いて静止画 DB 登録を実行します...");
                    Map<String, Object> registerSummary = runPictureRegister(ctx, registerParams);
                    Map<String, Object> combined = new LinkedHashMap<>(unzipSummary);
                    combined.putAll(registerSummary);
                    return combined;
                });
    }

    public ThumbnailDiffResponse getThumbnailDiff() {
        Path thumbnailsDir = requireThumbnailsDir();
        List<MovieInfo> movies = movieInfoRepository.findAll();
        Map<String, MovieInfo> dbByUid = new HashMap<>();
        for (MovieInfo movie : movies) {
            dbByUid.put(movie.getUid(), movie);
        }

        Set<String> failedUids = thumbnailFailureService.findAllFailedUids();
        Map<String, String> filesByUid = listDirectThumbnailFiles(thumbnailsDir);
        List<MissingThumbnailItem> missingAll = new ArrayList<>();
        int matched = 0;
        int excluded = 0;
        for (MovieInfo movie : dbByUid.values()) {
            if (filesByUid.containsKey(movie.getUid())) {
                matched++;
            } else if (failedUids.contains(movie.getUid())) {
                excluded++;
            } else {
                missingAll.add(
                        new MissingThumbnailItem(movie.getId(), movie.getUid(), movie.getTitle()));
            }
        }
        missingAll.sort(Comparator.comparing(MissingThumbnailItem::id).reversed());

        List<OrphanedThumbnailItem> orphanedAll = new ArrayList<>();
        for (Map.Entry<String, String> entry : filesByUid.entrySet()) {
            if (!dbByUid.containsKey(entry.getKey())) {
                orphanedAll.add(new OrphanedThumbnailItem(entry.getKey(), entry.getValue()));
            }
        }
        orphanedAll.sort(Comparator.comparing(OrphanedThumbnailItem::fileName));

        return new ThumbnailDiffResponse(
                dbByUid.size(),
                filesByUid.size(),
                matched,
                missingAll.size(),
                excluded,
                orphanedAll.size(),
                missingAll.subList(0, Math.min(PREVIEW_LIMIT, missingAll.size())),
                orphanedAll.subList(0, Math.min(PREVIEW_LIMIT, orphanedAll.size())));
    }

    public ThumbnailDeleteOrphansResponse deleteOrphanedThumbnails() {
        Path thumbnailsDir = requireThumbnailsDir();
        Set<String> dbUids = new HashSet<>();
        for (MovieInfo movie : movieInfoRepository.findAll()) {
            dbUids.add(movie.getUid());
        }

        Map<String, String> filesByUid = listDirectThumbnailFiles(thumbnailsDir);
        int deleted = 0;
        List<String> failedFiles = new ArrayList<>();

        for (Map.Entry<String, String> entry : filesByUid.entrySet()) {
            if (dbUids.contains(entry.getKey())) {
                continue;
            }
            String fileName = entry.getValue();
            if (!isSafeThumbnailFileName(fileName)) {
                failedFiles.add(fileName);
                continue;
            }
            Path target = thumbnailsDir.resolve(fileName).normalize();
            if (!target.startsWith(thumbnailsDir)) {
                failedFiles.add(fileName);
                continue;
            }
            try {
                if (Files.deleteIfExists(target)) {
                    deleted++;
                }
            } catch (IOException ex) {
                LOG.warn("Failed to delete orphaned thumbnail {}: {}", fileName, ex.getMessage());
                failedFiles.add(fileName);
            }
        }

        return new ThumbnailDeleteOrphansResponse(deleted, failedFiles.size(), failedFiles);
    }

    public AdminJobResponse startMovieCleanupScanJob() {
        return adminJobService.submit(
                "movies-cleanup-scan", "動画 DB 整合性スキャン（プレビュー）", this::runMovieCleanupScan);
    }

    public MovieCleanupExecuteResponse executeMovieCleanup() {
        MovieCleanupSnapshot snapshot = lastCleanupSnapshot.get();
        if (snapshot == null) {
            throw new ConflictException("先に動画 DB 整合性スキャンを実行してください。");
        }
        if (snapshot.diskFileCount() == 0 || snapshot.inaccessibleRootCount() > 0) {
            throw new ConflictException("全ての動画スキャン対象フォルダを正常に読み取れていないため、安全上削除を実行できません。");
        }

        MovieCleanupExecuteResponse result =
                transactionTemplate.execute(
                        status -> {
                            int deletedInfo =
                                    deleteInChunks(
                                            snapshot.missingMovieInfoUids(),
                                            movieInfoRepository::deleteByUidIn);
                            int deletedStats =
                                    deleteInChunks(
                                            snapshot.missingMovieStatsUids(),
                                            movieStatsRepository::deleteByUidIn);
                            return new MovieCleanupExecuteResponse(deletedInfo, deletedStats);
                        });

        lastCleanupSnapshot.set(null);
        return result != null ? result : new MovieCleanupExecuteResponse(0, 0);
    }

    private Map<String, Object> runPictureUnzip(JobContext ctx) throws IOException {
        Path picturesRoot = requirePicturesRoot();
        Path workDir =
                movieStreamService.resolvePathWithMapping(mediaProperties.getPicturesWorkDir());
        List<Path> zipFiles = listDirectZipFiles(picturesRoot);
        ctx.setTotal(zipFiles.size());
        ctx.setProcessed(0);

        int extracted = 0;
        int skippedExisting = 0;
        int movedZips = 0;
        int failed = 0;
        int extractedFilesTotal = 0;

        if (zipFiles.isEmpty()) {
            ctx.log("解凍対象の ZIP ファイルはありませんでした。");
            return buildUnzipSummary(0, 0, 0, 0, 0, 0);
        }

        Files.createDirectories(workDir);
        ctx.log("ZIP ファイルを " + zipFiles.size() + " 件検出しました。解凍を開始します。");

        int processed = 0;
        for (Path zipFile : zipFiles) {
            if (ctx.isCancelled()) {
                break;
            }
            String zipName = zipFile.getFileName().toString();
            String folderName = stripZipExtension(zipName).trim();
            if (folderName.isEmpty()) {
                failed++;
                ctx.log("[WARN] 不正な ZIP ファイル名をスキップしました: " + zipName);
                ctx.setProcessed(++processed);
                continue;
            }
            Path targetDir = picturesRoot.resolve(folderName).normalize();
            if (!targetDir.startsWith(picturesRoot)) {
                failed++;
                ctx.log("[WARN] 不正な展開先パスをスキップしました: " + zipName);
                ctx.setProcessed(++processed);
                continue;
            }
            if (Files.exists(targetDir)) {
                skippedExisting++;
                ctx.log("スキップ（既存フォルダあり）: " + zipName);
                ctx.setProcessed(++processed);
                continue;
            }

            try {
                int fileCount = extractZipSafely(zipFile, targetDir);
                if (fileCount == 0) {
                    deleteRecursivelyQuietly(targetDir);
                    failed++;
                    ctx.log("[WARN] 有効なファイルが含まれていないためスキップしました: " + zipName);
                } else {
                    moveFileToWorkDir(zipFile, workDir);
                    extracted++;
                    movedZips++;
                    extractedFilesTotal += fileCount;
                    ctx.log("解凍・退避完了: " + zipName + " (" + fileCount + " ファイル)");
                }
            } catch (Exception ex) {
                deleteRecursivelyQuietly(targetDir);
                failed++;
                ctx.log("[ERROR] 解凍失敗: " + zipName + " (" + ex.getMessage() + ")");
            }
            ctx.setProcessed(++processed);
        }

        return buildUnzipSummary(
                zipFiles.size(),
                extracted,
                skippedExisting,
                movedZips,
                failed,
                extractedFilesTotal);
    }

    private Map<String, Object> buildUnzipSummary(
            int totalZips,
            int extracted,
            int skippedExisting,
            int movedZips,
            int failed,
            int extractedFiles) {
        Map<String, Object> summary = new LinkedHashMap<>();
        summary.put("totalZips", totalZips);
        summary.put("extracted", extracted);
        summary.put("skippedExisting", skippedExisting);
        summary.put("movedZips", movedZips);
        summary.put("failed", failed);
        summary.put("extractedFiles", extractedFiles);
        return summary;
    }

    private Map<String, Object> runPictureRegister(JobContext ctx, NormalizedRegisterParams params)
            throws IOException {
        Path picturesRoot = requirePicturesRoot();
        ctx.log("静止画フォルダをスキャンしています...");

        Instant threshold =
                "days".equals(params.mode())
                        ? clock.instant().minus(params.days(), ChronoUnit.DAYS)
                        : null;
        LocalDate targetDate = params.targetDate();

        List<ScannedPictureFolder> candidates =
                scanPictureFolders(picturesRoot, threshold, targetDate, ctx);
        ctx.setTotal(candidates.size());
        ctx.setProcessed(0);
        ctx.log("スキャン完了: 対象フォルダ " + candidates.size() + " 件");

        if (candidates.isEmpty()) {
            if (params.prune()) {
                ctx.log("[WARN] 0 件検出のため安全上 prune をスキップしました（NAS 接続を確認してください）。");
            }
            Map<String, Object> empty = new LinkedHashMap<>();
            empty.put("scannedFolders", 0);
            empty.put("inserted", 0);
            empty.put("updated", 0);
            empty.put("pruned", 0);
            return empty;
        }

        Map<String, Object> summary =
                transactionTemplate.execute(
                        status -> {
                            Map<String, PictureInfo> existingByUid = new HashMap<>();
                            for (PictureInfo info : pictureInfoRepository.findAll()) {
                                existingByUid.put(info.getUid(), info);
                            }
                            Map<String, PictureStats> statsByUid = new HashMap<>();
                            for (PictureStats st : pictureStatsRepository.findAll()) {
                                statsByUid.put(st.getUid(), st);
                            }

                            List<PictureInfo> toSave = new ArrayList<>();
                            Set<String> foundUids = new HashSet<>();
                            int inserted = 0;
                            int updated = 0;
                            int processed = 0;

                            for (ScannedPictureFolder candidate : candidates) {
                                if (ctx.isCancelled()) {
                                    break;
                                }
                                foundUids.add(candidate.uid());
                                PictureStats stats = statsByUid.get(candidate.uid());
                                String coverImage = chooseCoverImage(candidate, stats);
                                PictureInfo existing = existingByUid.get(candidate.uid());
                                if (existing == null) {
                                    toSave.add(
                                            new PictureInfo(
                                                    candidate.uid(),
                                                    candidate.title(),
                                                    candidate.uncPath(),
                                                    candidate.relativePath(),
                                                    coverImage,
                                                    candidate.images().size(),
                                                    candidate.createdate()));
                                    inserted++;
                                } else {
                                    existing.updateMetadata(
                                            candidate.title(),
                                            candidate.uncPath(),
                                            candidate.relativePath(),
                                            coverImage,
                                            candidate.images().size(),
                                            candidate.createdate());
                                    toSave.add(existing);
                                    updated++;
                                }
                                ctx.setProcessed(++processed);
                            }

                            pictureInfoRepository.saveAll(toSave);

                            int pruned = 0;
                            if (params.prune() && !ctx.isCancelled()) {
                                List<String> staleUids = new ArrayList<>();
                                for (String uid : existingByUid.keySet()) {
                                    if (!foundUids.contains(uid)) {
                                        staleUids.add(uid);
                                    }
                                }
                                pruned =
                                        deleteInChunks(
                                                staleUids, pictureInfoRepository::deleteByUidIn);
                                ctx.log("NAS 上に存在しない " + pruned + " 件を picture_info から削除しました。");
                            }

                            Map<String, Object> result = new LinkedHashMap<>();
                            result.put("scannedFolders", candidates.size());
                            result.put("inserted", inserted);
                            result.put("updated", updated);
                            result.put("pruned", pruned);
                            return result;
                        });

        ctx.log(
                "DB 登録・同期完了: 新規 "
                        + summary.get("inserted")
                        + " 件 / 更新 "
                        + summary.get("updated")
                        + " 件 / 削除 "
                        + summary.get("pruned")
                        + " 件");
        return summary;
    }

    private String chooseCoverImage(ScannedPictureFolder candidate, PictureStats stats) {
        List<String> images = candidate.images();
        int idx = 0;
        if (stats != null && stats.getStartPage() != null && stats.getStartPage() > 1) {
            idx = Math.min(stats.getStartPage() - 1, images.size() - 1);
        }
        String fileName = images.get(idx);
        return candidate.relativePath().isEmpty()
                ? fileName
                : candidate.relativePath() + "/" + fileName;
    }

    private List<ScannedPictureFolder> scanPictureFolders(
            Path picturesRoot, Instant threshold, LocalDate targetDate, JobContext ctx)
            throws IOException {
        List<ScannedPictureFolder> results = new ArrayList<>();
        Files.walkFileTree(
                picturesRoot,
                new SimpleFileVisitor<>() {
                    @Override
                    public FileVisitResult preVisitDirectory(Path dir, BasicFileAttributes attrs) {
                        if (ctx.isCancelled()) {
                            return FileVisitResult.TERMINATE;
                        }
                        if (!dir.equals(picturesRoot)
                                && isIgnoredDir(dir.getFileName().toString())) {
                            return FileVisitResult.SKIP_SUBTREE;
                        }
                        List<Path> directImages = new ArrayList<>();
                        try (Stream<Path> entries = Files.list(dir)) {
                            entries.filter(Files::isRegularFile)
                                    .forEach(
                                            p -> {
                                                if (isSupportedImage(p.getFileName().toString())) {
                                                    directImages.add(p);
                                                }
                                            });
                        } catch (IOException ex) {
                            ctx.log("[WARN] フォルダ読み取り失敗: " + dir.getFileName());
                            return FileVisitResult.CONTINUE;
                        }
                        if (directImages.isEmpty()) {
                            return FileVisitResult.CONTINUE;
                        }

                        directImages.sort(
                                (a, b) ->
                                        PictureService.compareNatural(
                                                a.getFileName().toString(),
                                                b.getFileName().toString()));

                        Instant latest = safeModifiedInstant(dir);
                        for (Path img : directImages) {
                            Instant imgMod = safeModifiedInstant(img);
                            if (imgMod.isAfter(latest)) {
                                latest = imgMod;
                            }
                        }
                        LocalDate modDate = latest.atZone(TOKYO).toLocalDate();
                        if (targetDate != null && !modDate.equals(targetDate)) {
                            return FileVisitResult.CONTINUE;
                        }
                        if (threshold != null && latest.isBefore(threshold)) {
                            return FileVisitResult.CONTINUE;
                        }

                        String rel = picturesRoot.relativize(dir).toString().replace('\\', '/');
                        if (".".equals(rel)) {
                            rel = "";
                        }
                        String uncPath = buildUncPath(mediaProperties.getPicturesRoot(), rel);
                        String uid = sha512Hex(uncPath);
                        String title = dir.getFileName().toString();
                        List<String> imageNames =
                                directImages.stream().map(p -> p.getFileName().toString()).toList();
                        results.add(
                                new ScannedPictureFolder(
                                        uid, title, uncPath, rel, imageNames, modDate));
                        return FileVisitResult.CONTINUE;
                    }
                });
        return results;
    }

    private Map<String, Object> runMovieCleanupScan(JobContext ctx) throws IOException {
        List<String> roots = mediaProperties.getMovieScanRoots();
        ctx.log("動画スキャンを開始します（対象ルート数: " + roots.size() + "）");
        ctx.setTotal(roots.size());

        Map<String, DiskMovieFile> diskMap = new LinkedHashMap<>();
        int inaccessibleRoots = 0;
        int scannedRoots = 0;

        for (String rawRoot : roots) {
            if (ctx.isCancelled()) {
                break;
            }
            Path localRoot = resolvePathQuietly(rawRoot);
            if (localRoot == null || !Files.isDirectory(localRoot)) {
                inaccessibleRoots++;
                ctx.log("[WARN] スキャン対象フォルダにアクセスできません: " + rawRoot);
                ctx.setProcessed(++scannedRoots);
                continue;
            }
            int beforeCount = diskMap.size();
            Files.walkFileTree(
                    localRoot,
                    new SimpleFileVisitor<>() {
                        @Override
                        public FileVisitResult preVisitDirectory(
                                Path dir, BasicFileAttributes attrs) {
                            if (ctx.isCancelled()) {
                                return FileVisitResult.TERMINATE;
                            }
                            if (!dir.equals(localRoot)
                                    && isIgnoredDir(dir.getFileName().toString())) {
                                return FileVisitResult.SKIP_SUBTREE;
                            }
                            return FileVisitResult.CONTINUE;
                        }

                        @Override
                        public FileVisitResult visitFile(Path file, BasicFileAttributes attrs) {
                            if (ctx.isCancelled()) {
                                return FileVisitResult.TERMINATE;
                            }
                            String name = file.getFileName().toString();
                            if (isSupportedMovie(name)) {
                                String rel =
                                        localRoot.relativize(file).toString().replace('\\', '/');
                                String uncPath = buildUncPath(rawRoot, rel);
                                String uid = sha512Hex(uncPath);
                                diskMap.put(uid, new DiskMovieFile(uid, uncPath, name));
                            }
                            return FileVisitResult.CONTINUE;
                        }

                        @Override
                        public FileVisitResult visitFileFailed(Path file, IOException exc) {
                            return FileVisitResult.CONTINUE;
                        }
                    });
            ctx.log("ルート完了: " + rawRoot + " (" + (diskMap.size() - beforeCount) + " 件検出)");
            ctx.setProcessed(++scannedRoots);
        }

        List<MovieInfo> dbMovies = movieInfoRepository.findAll();
        List<MovieStats> dbStats = movieStatsRepository.findAll();
        Set<String> dbInfoUids = new HashSet<>();
        List<String> missingMovieInfoUids = new ArrayList<>();
        List<Map<String, Object>> missingMovieInfoPreview = new ArrayList<>();

        for (MovieInfo movie : dbMovies) {
            dbInfoUids.add(movie.getUid());
            if (!diskMap.containsKey(movie.getUid())) {
                missingMovieInfoUids.add(movie.getUid());
                if (missingMovieInfoPreview.size() < CLEANUP_PREVIEW_LIMIT) {
                    Map<String, Object> item = new LinkedHashMap<>();
                    item.put("id", movie.getId());
                    item.put("uid", movie.getUid());
                    item.put("title", movie.getTitle());
                    missingMovieInfoPreview.add(item);
                }
            }
        }

        List<String> missingMovieStatsUids = new ArrayList<>();
        for (MovieStats stats : dbStats) {
            if (!diskMap.containsKey(stats.getUid())) {
                missingMovieStatsUids.add(stats.getUid());
            }
        }

        List<Map<String, Object>> unregisteredPreview = new ArrayList<>();
        int unregisteredCount = 0;
        for (DiskMovieFile diskFile : diskMap.values()) {
            if (!dbInfoUids.contains(diskFile.uid())) {
                unregisteredCount++;
                if (unregisteredPreview.size() < CLEANUP_PREVIEW_LIMIT) {
                    Map<String, Object> item = new LinkedHashMap<>();
                    item.put("fileName", diskFile.fileName());
                    item.put("path", diskFile.uncPath());
                    item.put("uid", diskFile.uid());
                    unregisteredPreview.add(item);
                }
            }
        }

        boolean safeToDelete =
                !ctx.isCancelled()
                        && inaccessibleRoots == 0
                        && !diskMap.isEmpty()
                        && (!missingMovieInfoUids.isEmpty() || !missingMovieStatsUids.isEmpty());

        if (!ctx.isCancelled() && inaccessibleRoots == 0 && !diskMap.isEmpty()) {
            lastCleanupSnapshot.set(
                    new MovieCleanupSnapshot(
                            clock.instant(),
                            diskMap.size(),
                            inaccessibleRoots,
                            List.copyOf(missingMovieInfoUids),
                            List.copyOf(missingMovieStatsUids)));
        } else {
            lastCleanupSnapshot.set(null);
        }

        ctx.log(
                "スキャン集計: ディスク "
                        + diskMap.size()
                        + " 件 / DB不要(movieinfo) "
                        + missingMovieInfoUids.size()
                        + " 件 / DB不要(movie_stats) "
                        + missingMovieStatsUids.size()
                        + " 件 / 未登録ファイル "
                        + unregisteredCount
                        + " 件");

        Map<String, Object> summary = new LinkedHashMap<>();
        summary.put("diskFileCount", diskMap.size());
        summary.put("inaccessibleRootCount", inaccessibleRoots);
        summary.put("dbMovieInfoCount", dbMovies.size());
        summary.put("dbMovieStatsCount", dbStats.size());
        summary.put("missingMovieInfoCount", missingMovieInfoUids.size());
        summary.put("missingMovieStatsCount", missingMovieStatsUids.size());
        summary.put("unregisteredFileCount", unregisteredCount);
        summary.put("canExecuteDelete", safeToDelete);
        summary.put("missingMovieInfoPreview", missingMovieInfoPreview);
        summary.put(
                "missingMovieStatsPreview",
                missingMovieStatsUids.subList(
                        0, Math.min(CLEANUP_PREVIEW_LIMIT, missingMovieStatsUids.size())));
        summary.put("unregisteredFilePreview", unregisteredPreview);
        return summary;
    }

    int extractZipSafely(Path zipFile, Path targetDir) throws IOException {
        try (ZipFile zf = new ZipFile(zipFile.toFile(), Charset.forName("MS932"))) {
            List<ZipEntryRecord> fileEntries = new ArrayList<>();
            Enumeration<? extends ZipEntry> entries = zf.entries();
            while (entries.hasMoreElements()) {
                ZipEntry entry = entries.nextElement();
                if (entry.isDirectory()) {
                    continue;
                }
                List<String> segments = parseZipEntrySegments(entry.getName());
                if (segments == null || segments.isEmpty()) {
                    continue;
                }
                fileEntries.add(new ZipEntryRecord(entry, segments));
            }
            if (fileEntries.isEmpty()) {
                return 0;
            }

            boolean stripTopWrapper = shouldStripTopWrapper(fileEntries);
            Files.createDirectories(targetDir);
            int written = 0;

            for (ZipEntryRecord record : fileEntries) {
                List<String> relSegments =
                        stripTopWrapper
                                ? record.segments().subList(1, record.segments().size())
                                : record.segments();
                if (relSegments.isEmpty()) {
                    continue;
                }
                Path outPath = targetDir;
                for (String segment : relSegments) {
                    outPath = outPath.resolve(segment);
                }
                outPath = outPath.normalize();
                if (!outPath.startsWith(targetDir)) {
                    throw new IOException("ZIP 内に不正な相対パスが含まれています: " + record.entry().getName());
                }
                Path parent = outPath.getParent();
                if (parent != null) {
                    Files.createDirectories(parent);
                }
                try (InputStream in = zf.getInputStream(record.entry())) {
                    Files.copy(in, outPath, StandardCopyOption.REPLACE_EXISTING);
                }
                written++;
            }
            return written;
        }
    }

    private boolean shouldStripTopWrapper(List<ZipEntryRecord> fileEntries) {
        String commonFirst = null;
        for (ZipEntryRecord record : fileEntries) {
            if (record.segments().size() < 2) {
                return false;
            }
            String first = record.segments().get(0);
            if (commonFirst == null) {
                commonFirst = first;
            } else if (!commonFirst.equals(first)) {
                return false;
            }
        }
        return commonFirst != null;
    }

    private List<String> parseZipEntrySegments(String rawName) throws IOException {
        if (rawName == null || rawName.isBlank()) {
            return null;
        }
        String unified = rawName.replace('\\', '/');
        if (unified.startsWith("/") || unified.contains("\0")) {
            throw new IOException("ZIP 内に不正な絶対パスが含まれています: " + rawName);
        }
        List<String> segments = new ArrayList<>();
        for (String part : unified.split("/")) {
            if (part.isEmpty() || ".".equals(part)) {
                continue;
            }
            if ("..".equals(part)) {
                throw new IOException("ZIP 内に親ディレクトリ参照が含まれています: " + rawName);
            }
            segments.add(part);
        }
        if (segments.isEmpty()) {
            return null;
        }
        if ("__macosx".equals(segments.get(0).toLowerCase(Locale.ROOT))) {
            return null;
        }
        String fileName = segments.get(segments.size() - 1).toLowerCase(Locale.ROOT);
        if (fileName.startsWith("._") || IGNORED_FILES.contains(fileName)) {
            return null;
        }
        return segments;
    }

    private void moveFileToWorkDir(Path sourceZip, Path workDir) throws IOException {
        String fileName = sourceZip.getFileName().toString();
        Path dest = workDir.resolve(fileName);
        if (Files.exists(dest)) {
            String stem = stripZipExtension(fileName);
            String stamp =
                    DateTimeFormatter.ofPattern("yyyyMMddHHmmss")
                            .withZone(TOKYO)
                            .format(clock.instant());
            dest = workDir.resolve(stem + "_" + stamp + ".zip");
        }
        try {
            Files.move(sourceZip, dest, StandardCopyOption.REPLACE_EXISTING);
        } catch (IOException ex) {
            Files.copy(sourceZip, dest, StandardCopyOption.REPLACE_EXISTING);
            Files.deleteIfExists(sourceZip);
        }
    }

    private NormalizedRegisterParams validateRegisterParams(PictureRegisterJobRequest request) {
        String mode =
                (request == null || request.mode() == null || request.mode().isBlank())
                        ? "all"
                        : request.mode().trim();
        int days = (request != null && request.days() != null) ? request.days() : 1;
        boolean prune = request != null && Boolean.TRUE.equals(request.prune());

        if (prune && !"all".equals(mode)) {
            throw new InvalidRangeException("prune は mode=all のときのみ指定できます（部分スキャンでの誤削除防止）。");
        }

        LocalDate targetDate = null;
        if ("day".equals(mode)) {
            if (request == null || request.day() == null || request.day().isBlank()) {
                throw new InvalidRangeException("mode=day の場合は day (YYYY-MM-DD) を指定してください。");
            }
            try {
                targetDate =
                        LocalDate.parse(request.day().trim(), DateTimeFormatter.ISO_LOCAL_DATE);
            } catch (DateTimeParseException ex) {
                throw new InvalidRangeException("day は YYYY-MM-DD 形式で指定してください。");
            }
        }
        return new NormalizedRegisterParams(mode, days, targetDate, prune);
    }

    boolean isFfmpegAvailable() {
        Process process = null;
        try {
            ProcessBuilder pb = new ProcessBuilder(mediaProperties.getFfmpegPath(), "-version");
            pb.redirectErrorStream(true);
            pb.redirectOutput(ProcessBuilder.Redirect.DISCARD);
            process = pb.start();
            boolean finished = process.waitFor(3L, TimeUnit.SECONDS);
            return finished && process.exitValue() == 0;
        } catch (Exception ex) {
            return false;
        } finally {
            if (process != null && process.isAlive()) {
                process.destroyForcibly();
            }
        }
    }

    static String buildUncPath(String rawRoot, String relativePath) {
        String normalizedRoot = rawRoot.trim().replace('/', '\\');
        while (normalizedRoot.endsWith("\\")) {
            normalizedRoot = normalizedRoot.substring(0, normalizedRoot.length() - 1);
        }
        if (relativePath == null || relativePath.isBlank()) {
            return normalizedRoot;
        }
        String normalizedRel = relativePath.trim().replace('/', '\\');
        while (normalizedRel.startsWith("\\")) {
            normalizedRel = normalizedRel.substring(1);
        }
        return normalizedRoot + "\\" + normalizedRel;
    }

    static String sha512Hex(String input) {
        try {
            MessageDigest digest = MessageDigest.getInstance("SHA-512");
            byte[] hash = digest.digest(input.getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(hash);
        } catch (NoSuchAlgorithmException ex) {
            throw new IllegalStateException("SHA-512 algorithm is unavailable", ex);
        }
    }

    private Path requirePicturesRoot() {
        Path root = resolvePathQuietly(mediaProperties.getPicturesRoot());
        if (root == null || !Files.isDirectory(root)) {
            throw new ResourceNotFoundException(
                    "静止画フォルダにアクセスできません。マウント設定を確認してください: " + mediaProperties.getPicturesRoot());
        }
        return root;
    }

    private Path requireThumbnailsDir() {
        Path dir = resolvePathQuietly(mediaProperties.getThumbnailsDir());
        if (dir == null || !Files.isDirectory(dir)) {
            throw new ResourceNotFoundException(
                    "サムネイルフォルダが見つかりません。設定を確認してください: " + mediaProperties.getThumbnailsDir());
        }
        return dir;
    }

    private Path resolvePathQuietly(String rawDir) {
        if (rawDir == null || rawDir.isBlank()) {
            return null;
        }
        try {
            return movieStreamService.resolvePathWithMapping(rawDir);
        } catch (RuntimeException ex) {
            return null;
        }
    }

    private List<Path> listDirectZipFiles(Path dir) {
        List<Path> result = new ArrayList<>();
        try (Stream<Path> entries = Files.list(dir)) {
            entries.filter(Files::isRegularFile)
                    .forEach(
                            p -> {
                                String name = p.getFileName().toString();
                                String lower = name.toLowerCase(Locale.ROOT);
                                if (!lower.startsWith(".") && lower.endsWith(".zip")) {
                                    result.add(p);
                                }
                            });
        } catch (IOException ex) {
            LOG.debug("Failed to list ZIP files in {}: {}", dir, ex.getMessage());
        }
        result.sort(
                (a, b) ->
                        PictureService.compareNatural(
                                a.getFileName().toString(), b.getFileName().toString()));
        return result;
    }

    private Map<String, String> listDirectThumbnailFiles(Path dir) {
        Map<String, String> result = new HashMap<>();
        try (Stream<Path> entries = Files.list(dir)) {
            entries.filter(Files::isRegularFile)
                    .forEach(
                            p -> {
                                String name = p.getFileName().toString();
                                String lower = name.toLowerCase(Locale.ROOT);
                                if (lower.endsWith(".jpg") && name.length() > 4) {
                                    String stem = name.substring(0, name.length() - 4);
                                    result.put(stem, name);
                                }
                            });
        } catch (IOException ex) {
            LOG.debug("Failed to list thumbnail files in {}: {}", dir, ex.getMessage());
        }
        return result;
    }

    private boolean isSafeThumbnailFileName(String fileName) {
        return fileName != null
                && !fileName.isBlank()
                && !fileName.contains("/")
                && !fileName.contains("\\")
                && !fileName.contains("..")
                && fileName.toLowerCase(Locale.ROOT).endsWith(".jpg");
    }

    private boolean isIgnoredDir(String name) {
        String lower = name.toLowerCase(Locale.ROOT);
        return lower.startsWith(".") || IGNORED_DIRS.contains(lower);
    }

    private boolean isSupportedImage(String name) {
        String lower = name.toLowerCase(Locale.ROOT);
        if (lower.startsWith(".") || IGNORED_FILES.contains(lower)) {
            return false;
        }
        return IMAGE_EXTENSIONS.contains(extractExtension(lower));
    }

    private boolean isSupportedMovie(String name) {
        String lower = name.toLowerCase(Locale.ROOT);
        if (lower.startsWith(".")) {
            return false;
        }
        return MOVIE_EXTENSIONS.contains(extractExtension(lower));
    }

    private String extractExtension(String lowerFileName) {
        int dot = lowerFileName.lastIndexOf('.');
        if (dot < 0 || dot == lowerFileName.length() - 1) {
            return "";
        }
        return lowerFileName.substring(dot + 1);
    }

    private String stripZipExtension(String fileName) {
        if (fileName.toLowerCase(Locale.ROOT).endsWith(".zip")) {
            return fileName.substring(0, fileName.length() - 4);
        }
        return fileName;
    }

    private Instant safeModifiedInstant(Path path) {
        try {
            return Files.getLastModifiedTime(path).toInstant();
        } catch (IOException ex) {
            return clock.instant();
        }
    }

    private void deleteRecursivelyQuietly(Path dir) {
        if (!Files.exists(dir)) {
            return;
        }
        try (Stream<Path> walk = Files.walk(dir)) {
            walk.sorted(Comparator.reverseOrder())
                    .forEach(
                            p -> {
                                try {
                                    Files.deleteIfExists(p);
                                } catch (IOException ignored) {
                                    // best-effort cleanup
                                }
                            });
        } catch (IOException ignored) {
            // best-effort cleanup
        }
    }

    private int deleteInChunks(
            List<String> uids, java.util.function.ToIntFunction<List<String>> deleter) {
        if (uids == null || uids.isEmpty()) {
            return 0;
        }
        int total = 0;
        for (int i = 0; i < uids.size(); i += DELETE_BATCH_SIZE) {
            List<String> chunk = uids.subList(i, Math.min(i + DELETE_BATCH_SIZE, uids.size()));
            total += deleter.applyAsInt(chunk);
        }
        return total;
    }

    private record NormalizedRegisterParams(
            String mode, int days, LocalDate targetDate, boolean prune) {}

    private record ScannedPictureFolder(
            String uid,
            String title,
            String uncPath,
            String relativePath,
            List<String> images,
            LocalDate createdate) {}

    private record DiskMovieFile(String uid, String uncPath, String fileName) {}

    private record ZipEntryRecord(ZipEntry entry, List<String> segments) {}

    private record MovieCleanupSnapshot(
            Instant scannedAt,
            int diskFileCount,
            int inaccessibleRootCount,
            List<String> missingMovieInfoUids,
            List<String> missingMovieStatsUids) {}
}
