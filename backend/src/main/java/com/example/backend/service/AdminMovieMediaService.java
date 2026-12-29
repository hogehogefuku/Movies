package com.example.backend.service;

import com.example.backend.config.MediaProperties;
import com.example.backend.dto.AdminJobResponse;
import com.example.backend.dto.MovieRegisterJobRequest;
import com.example.backend.dto.ThumbnailGenerateJobRequest;
import com.example.backend.entity.MovieInfo;
import com.example.backend.exception.InvalidRangeException;
import com.example.backend.exception.ResourceNotFoundException;
import com.example.backend.repository.MovieInfoRepository;
import com.example.backend.service.AdminJobService.JobContext;
import java.awt.Color;
import java.awt.Graphics2D;
import java.awt.RenderingHints;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.FileVisitResult;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.SimpleFileVisitor;
import java.nio.file.StandardCopyOption;
import java.nio.file.attribute.BasicFileAttributes;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.time.format.DateTimeParseException;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.Iterator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.TimeUnit;
import javax.imageio.IIOImage;
import javax.imageio.ImageIO;
import javax.imageio.ImageWriteParam;
import javax.imageio.ImageWriter;
import javax.imageio.stream.ImageOutputStream;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;

@Service
public class AdminMovieMediaService {

    private static final Logger LOG = LoggerFactory.getLogger(AdminMovieMediaService.class);
    private static final ZoneId TOKYO = ZoneId.of("Asia/Tokyo");
    private static final Set<String> MOVIE_REGISTER_EXTENSIONS = Set.of("mp4", "avi", "m4v", "wmv");
    private static final Set<String> THUMBNAIL_EXTENSIONS =
            Set.of("mp4", "avi", "m4v", "wmv", "dcv");
    private static final Set<String> IGNORED_DIRS =
            Set.of("@eadir", "#recycle", ".git", "__pycache__", "__macosx", "_trash");
    private static final int GRID_COLS = 3;
    private static final int GRID_ROWS = 10;
    private static final int TOTAL_GRID_IMAGES = GRID_COLS * GRID_ROWS;
    private static final int THUMB_CELL_WIDTH = 320;
    private static final float JPEG_QUALITY = 0.95f;
    private static final int DB_SAVE_BATCH_SIZE = 50;
    private static final long FFPROBE_TIMEOUT_SECONDS = 10L;
    private static final long FFMPEG_FRAME_TIMEOUT_SECONDS = 10L;
    private static final long PROCESS_POLL_MILLIS = 250L;
    private static final int MAX_CONSECUTIVE_FRAME_FAILURES = 5;

    private final AdminJobService adminJobService;
    private final MovieInfoRepository movieInfoRepository;
    private final MovieStreamService movieStreamService;
    private final ThumbnailFailureService thumbnailFailureService;
    private final MediaProperties mediaProperties;
    private final TransactionTemplate transactionTemplate;
    private final Clock clock;

    public AdminMovieMediaService(
            AdminJobService adminJobService,
            MovieInfoRepository movieInfoRepository,
            MovieStreamService movieStreamService,
            ThumbnailFailureService thumbnailFailureService,
            MediaProperties mediaProperties,
            TransactionTemplate transactionTemplate,
            Clock clock) {
        this.adminJobService = adminJobService;
        this.movieInfoRepository = movieInfoRepository;
        this.movieStreamService = movieStreamService;
        this.thumbnailFailureService = thumbnailFailureService;
        this.mediaProperties = mediaProperties;
        this.transactionTemplate = transactionTemplate;
        this.clock = clock;
    }

    public AdminJobResponse startMovieRegisterJob(MovieRegisterJobRequest request) {
        NormalizedMovieRegisterParams params = validateMovieRegisterParams(request);
        String title = "動画 DB 登録・更新 (" + params.mode() + ")";
        return adminJobService.submit(
                "movies-register", title, ctx -> runMovieRegister(ctx, params));
    }

    public AdminJobResponse startThumbnailGenerateJob(ThumbnailGenerateJobRequest request) {
        NormalizedThumbnailParams params = validateThumbnailParams(request);
        String title = "動画サムネイル生成 (" + params.mode() + ")";
        return adminJobService.submit(
                "thumbnails-generate", title, ctx -> runThumbnailGenerate(ctx, params));
    }

    public AdminJobResponse startMovieRegisterAndThumbnailsJob(MovieRegisterJobRequest request) {
        NormalizedMovieRegisterParams regParams = validateMovieRegisterParams(request);
        NormalizedThumbnailParams thumbParams =
                new NormalizedThumbnailParams("missing", 1, null, null, false);
        return adminJobService.submit(
                "movies-register-and-thumbnails",
                "動画 DB 登録 ＋ 不足サムネイル生成",
                ctx -> {
                    Map<String, Object> regSummary = runMovieRegister(ctx, regParams);
                    if (ctx.isCancelled()) {
                        return regSummary;
                    }
                    ctx.log("続いて不足サムネイルの自動生成を実行します...");
                    Map<String, Object> thumbSummary = runThumbnailGenerate(ctx, thumbParams);
                    Map<String, Object> combined = new LinkedHashMap<>(regSummary);
                    combined.putAll(thumbSummary);
                    return combined;
                });
    }

    private Map<String, Object> runMovieRegister(
            JobContext ctx, NormalizedMovieRegisterParams params) throws IOException {
        ctx.log("動画フォルダをスキャンしています（mode=" + params.mode() + "）...");

        Map<String, MovieInfo> existingByUid = new HashMap<>();
        for (MovieInfo info : movieInfoRepository.findAll()) {
            existingByUid.put(info.getUid(), info);
        }

        Instant threshold =
                "days".equals(params.mode())
                        ? clock.instant().minus(params.days(), ChronoUnit.DAYS)
                        : null;
        LocalDate targetDate = params.targetDate();
        String targetUid = params.uid();
        boolean unregisteredOnly = "unregistered".equals(params.mode());

        List<ScannedMovieFile> targets =
                scanMovieFiles(
                        MOVIE_REGISTER_EXTENSIONS,
                        threshold,
                        targetDate,
                        targetUid,
                        unregisteredOnly ? existingByUid.keySet() : null,
                        ctx);

        ctx.setTotal(targets.size());
        ctx.setProcessed(0);
        ctx.log("対象動画ファイル: " + targets.size() + " 件");

        if (targets.isEmpty()) {
            return buildMovieRegisterSummary(0, 0, 0, 0);
        }

        int inserted = 0;
        int updated = 0;
        int failed = 0;
        int processed = 0;
        List<MovieInfo> batch = new ArrayList<>();

        for (ScannedMovieFile item : targets) {
            if (ctx.isCancelled()) {
                break;
            }
            try {
                int durationSec =
                        (int)
                                Math.floor(
                                        Math.max(0.0, probeDurationSeconds(item.localFile(), ctx)));
                MovieInfo existing = existingByUid.get(item.uid());
                if (existing == null) {
                    MovieInfo created =
                            new MovieInfo(
                                    item.uid(),
                                    item.fileName(),
                                    item.uncPath(),
                                    item.modifiedDate(),
                                    0,
                                    0,
                                    durationSec);
                    batch.add(created);
                    existingByUid.put(item.uid(), created);
                    inserted++;
                } else {
                    existing.update(
                            item.fileName(),
                            item.uncPath(),
                            item.modifiedDate(),
                            existing.getUncensoredFlag(),
                            existing.getMosaicRemovalFlag(),
                            durationSec);
                    batch.add(existing);
                    updated++;
                }

                if (batch.size() >= DB_SAVE_BATCH_SIZE) {
                    flushMovieBatch(List.copyOf(batch));
                    batch.clear();
                }
            } catch (Exception ex) {
                failed++;
                ctx.log("[WARN] 処理失敗: " + item.fileName() + " (" + ex.getMessage() + ")");
            }

            processed++;
            ctx.setProcessed(processed);
            if (processed % 20 == 0 || processed == targets.size()) {
                ctx.log("進捗: " + processed + " / " + targets.size() + " 件解析済み");
            }
        }

        if (!batch.isEmpty()) {
            flushMovieBatch(List.copyOf(batch));
            batch.clear();
        }

        ctx.log("動画 DB 登録完了: 新規 " + inserted + " 件 / 更新 " + updated + " 件 / 失敗 " + failed + " 件");
        return buildMovieRegisterSummary(targets.size(), inserted, updated, failed);
    }

    private void flushMovieBatch(List<MovieInfo> batch) {
        transactionTemplate.executeWithoutResult(status -> movieInfoRepository.saveAll(batch));
    }

    private Map<String, Object> runThumbnailGenerate(
            JobContext ctx, NormalizedThumbnailParams params) throws IOException {
        Path thumbsDir = resolveWritableThumbnailsDir();
        ctx.log("サムネイル出力先: " + thumbsDir);

        boolean overwrite = params.overwrite() || "uid".equals(params.mode());
        Set<String> excludedFailedUids =
                overwrite ? Set.of() : thumbnailFailureService.findAllFailedUids();

        List<ThumbnailTarget> targets;
        if ("missing".equals(params.mode())) {
            targets = collectMissingThumbnailTargets(thumbsDir, excludedFailedUids, ctx);
        } else {
            Instant threshold =
                    "days".equals(params.mode())
                            ? clock.instant().minus(params.days(), ChronoUnit.DAYS)
                            : null;
            List<ScannedMovieFile> scanned =
                    scanMovieFiles(
                            THUMBNAIL_EXTENSIONS,
                            threshold,
                            params.targetDate(),
                            params.uid(),
                            excludedFailedUids.isEmpty() ? null : excludedFailedUids,
                            ctx);
            targets = new ArrayList<>();
            for (ScannedMovieFile file : scanned) {
                targets.add(new ThumbnailTarget(file.uid(), file.fileName(), file.localFile()));
            }
        }

        ctx.setTotal(targets.size());
        ctx.setProcessed(0);
        ctx.log("サムネイル生成対象: " + targets.size() + " 件");

        if (targets.isEmpty()) {
            return buildThumbnailSummary(0, 0, 0, 0);
        }

        int created = 0;
        int skipped = 0;
        int failed = 0;
        int processed = 0;

        for (ThumbnailTarget target : targets) {
            if (ctx.isCancelled()) {
                break;
            }
            Path outFile = thumbsDir.resolve(target.uid() + ".jpg").normalize();
            if (!outFile.startsWith(thumbsDir)) {
                failed++;
                ctx.setProcessed(++processed);
                continue;
            }
            if (!overwrite && Files.exists(outFile)) {
                skipped++;
                ctx.setProcessed(++processed);
                continue;
            }
            if (!Files.isRegularFile(target.localFile())) {
                failed++;
                thumbnailFailureService.recordFailure(target.uid(), "動画ファイルが見つかりません");
                ctx.log("[WARN] 動画ファイルが見つかりません: " + target.fileName());
                ctx.setProcessed(++processed);
                continue;
            }

            try {
                String failureReason =
                        generateGridThumbnailWithReason(target.localFile(), outFile, ctx);
                if (failureReason == null) {
                    created++;
                    thumbnailFailureService.removeFailure(target.uid());
                    ctx.log("生成完了: " + target.fileName());
                } else if (!ctx.isCancelled()) {
                    failed++;
                    thumbnailFailureService.recordFailure(target.uid(), failureReason);
                    ctx.log("[WARN] " + failureReason + "（次回以降自動除外）: " + target.fileName());
                }
            } catch (Exception ex) {
                failed++;
                String errReason = "サムネイル生成エラー: " + ex.getMessage();
                thumbnailFailureService.recordFailure(target.uid(), errReason);
                ctx.log("[ERROR] " + errReason + "（次回以降自動除外）: " + target.fileName());
            }
            ctx.setProcessed(++processed);
        }

        ctx.log("サムネイル生成完了: 生成 " + created + " 件 / スキップ " + skipped + " 件 / 失敗 " + failed + " 件");
        return buildThumbnailSummary(targets.size(), created, skipped, failed);
    }

    private List<ThumbnailTarget> collectMissingThumbnailTargets(
            Path thumbsDir, Set<String> excludedFailedUids, JobContext ctx) {
        List<MovieInfo> movies = movieInfoRepository.findAll();
        List<ThumbnailTarget> targets = new ArrayList<>();
        int unresolved = 0;
        int skippedFailed = 0;
        for (MovieInfo movie : movies) {
            if (ctx.isCancelled()) {
                break;
            }
            Path thumbFile = thumbsDir.resolve(movie.getUid() + ".jpg");
            if (Files.exists(thumbFile)) {
                continue;
            }
            if (excludedFailedUids.contains(movie.getUid())) {
                skippedFailed++;
                continue;
            }
            if (movie.getPath() == null || movie.getPath().isBlank()) {
                unresolved++;
                continue;
            }
            try {
                Path localFile = movieStreamService.resolveLocalPath(movie.getPath());
                if (Files.isRegularFile(localFile)) {
                    targets.add(new ThumbnailTarget(movie.getUid(), movie.getTitle(), localFile));
                } else {
                    unresolved++;
                }
            } catch (RuntimeException ex) {
                unresolved++;
            }
        }
        if (skippedFailed > 0) {
            ctx.log("過去の生成失敗記録により " + skippedFailed + " 件を自動除外しました（DB 整理タブで確認・退避できます）。");
        }
        if (unresolved > 0) {
            ctx.log("[WARN] 実ファイルが見つからずスキップした未生成レコード: " + unresolved + " 件");
        }
        return targets;
    }

    boolean generateGridThumbnail(Path videoFile, Path outputFile, JobContext ctx)
            throws IOException {
        return generateGridThumbnailWithReason(videoFile, outputFile, ctx) == null;
    }

    String generateGridThumbnailWithReason(Path videoFile, Path outputFile, JobContext ctx)
            throws IOException {
        double durationSec = probeDurationSeconds(videoFile, ctx);
        if (durationSec <= 0.0) {
            return "再生時間を取得できませんでした (ffprobe)";
        }

        List<BufferedImage> frames = new ArrayList<>(TOTAL_GRID_IMAGES);
        double step = durationSec / (TOTAL_GRID_IMAGES + 1);
        int cellHeight = -1;
        int consecutiveFailures = 0;

        for (int i = 1; i <= TOTAL_GRID_IMAGES; i++) {
            if (ctx != null && ctx.isCancelled()) {
                return "キャンセルされました";
            }
            double seekSec = step * i;
            BufferedImage frame = extractFrameAt(videoFile, seekSec, ctx);
            if (frame != null) {
                consecutiveFailures = 0;
                BufferedImage scaled = scaleToWidth(frame, THUMB_CELL_WIDTH);
                if (cellHeight < 0) {
                    cellHeight = scaled.getHeight();
                }
                frames.add(scaled);
            } else {
                consecutiveFailures++;
                frames.add(null);
                if (cellHeight < 0 && consecutiveFailures >= MAX_CONSECUTIVE_FRAME_FAILURES) {
                    return "フレーム抽出に失敗しました (連続失敗・破損または非対応形式)";
                }
            }
        }

        if (cellHeight <= 0) {
            return "フレーム抽出に失敗しました (有効フレームなし)";
        }

        BufferedImage grid =
                new BufferedImage(
                        THUMB_CELL_WIDTH * GRID_COLS,
                        cellHeight * GRID_ROWS,
                        BufferedImage.TYPE_INT_RGB);
        Graphics2D g2d = grid.createGraphics();
        try {
            g2d.setColor(Color.BLACK);
            g2d.fillRect(0, 0, grid.getWidth(), grid.getHeight());
            g2d.setRenderingHint(
                    RenderingHints.KEY_INTERPOLATION, RenderingHints.VALUE_INTERPOLATION_BILINEAR);

            for (int idx = 0; idx < TOTAL_GRID_IMAGES; idx++) {
                BufferedImage cell = frames.get(idx);
                if (cell == null) {
                    continue;
                }
                int row = idx / GRID_COLS;
                int col = idx % GRID_COLS;
                g2d.drawImage(
                        cell,
                        col * THUMB_CELL_WIDTH,
                        row * cellHeight,
                        THUMB_CELL_WIDTH,
                        cellHeight,
                        null);
            }
        } finally {
            g2d.dispose();
        }

        writeJpegAtomically(grid, outputFile);
        return null;
    }

    BufferedImage extractFrameAt(Path videoFile, double seekSeconds) {
        return extractFrameAt(videoFile, seekSeconds, null);
    }

    BufferedImage extractFrameAt(Path videoFile, double seekSeconds, JobContext ctx) {
        List<String> command =
                List.of(
                        mediaProperties.getFfmpegPath(),
                        "-nostdin",
                        "-hide_banner",
                        "-loglevel",
                        "error",
                        "-ss",
                        String.format(Locale.ROOT, "%.3f", Math.max(0.0, seekSeconds)),
                        "-i",
                        videoFile.toString(),
                        "-an",
                        "-sn",
                        "-dn",
                        "-frames:v",
                        "1",
                        "-vf",
                        "scale=" + THUMB_CELL_WIDTH + ":-2",
                        "-q:v",
                        "2",
                        "-f",
                        "image2pipe",
                        "-vcodec",
                        "mjpeg",
                        "pipe:1");

        byte[] bytes = runProcessCaptureStdout(command, FFMPEG_FRAME_TIMEOUT_SECONDS * 1000L, ctx);
        if (bytes == null || bytes.length == 0) {
            return null;
        }
        try {
            return ImageIO.read(new java.io.ByteArrayInputStream(bytes));
        } catch (Exception ex) {
            LOG.debug("Frame decode failed at {}s: {}", seekSeconds, ex.getMessage());
            return null;
        }
    }

    double probeDurationSeconds(Path videoFile) {
        return probeDurationSeconds(videoFile, null);
    }

    double probeDurationSeconds(Path videoFile, JobContext ctx) {
        List<String> command =
                List.of(
                        mediaProperties.getFfprobePath(),
                        "-v",
                        "error",
                        "-show_entries",
                        "format=duration",
                        "-of",
                        "default=noprint_wrappers=1:nokey=1",
                        videoFile.toString());
        byte[] bytes = runProcessCaptureStdout(command, FFPROBE_TIMEOUT_SECONDS * 1000L, ctx);
        if (bytes == null || bytes.length == 0) {
            return 0.0;
        }
        try {
            String raw = new String(bytes, StandardCharsets.UTF_8).trim();
            if (raw.isEmpty() || "N/A".equalsIgnoreCase(raw)) {
                return 0.0;
            }
            double parsed = Double.parseDouble(raw);
            return Double.isFinite(parsed) && parsed > 0.0 ? parsed : 0.0;
        } catch (Exception ex) {
            LOG.debug("ffprobe duration parse failed: {}", ex.getMessage());
            return 0.0;
        }
    }

    byte[] runProcessCaptureStdout(List<String> command, long timeoutMillis, JobContext ctx) {
        Process process = null;
        try {
            ProcessBuilder pb = new ProcessBuilder(command);
            pb.redirectError(ProcessBuilder.Redirect.DISCARD);
            process = pb.start();
            try {
                process.getOutputStream().close();
            } catch (IOException ignored) {
                // ignore stdin close failure
            }

            final InputStream stdout = process.getInputStream();
            CompletableFuture<byte[]> reader =
                    CompletableFuture.supplyAsync(() -> readAllBytesNoThrow(stdout));

            long deadlineNanos = System.nanoTime() + TimeUnit.MILLISECONDS.toNanos(timeoutMillis);
            boolean finished = false;
            while (System.nanoTime() < deadlineNanos) {
                if (ctx != null && ctx.isCancelled()) {
                    destroyQuietly(process);
                    return null;
                }
                long remainingMillis =
                        Math.max(
                                1L,
                                TimeUnit.NANOSECONDS.toMillis(deadlineNanos - System.nanoTime()));
                long waitStep = Math.min(PROCESS_POLL_MILLIS, remainingMillis);
                if (process.waitFor(waitStep, TimeUnit.MILLISECONDS)) {
                    finished = true;
                    break;
                }
            }

            if (!finished) {
                LOG.warn("Process timed out after {}ms: {}", timeoutMillis, command.get(0));
                destroyQuietly(process);
                return null;
            }

            byte[] output = reader.get(2L, TimeUnit.SECONDS);
            return process.exitValue() == 0 ? output : null;
        } catch (InterruptedException ex) {
            Thread.currentThread().interrupt();
            destroyQuietly(process);
            return null;
        } catch (Exception ex) {
            LOG.debug("Process execution failed ({}): {}", command.get(0), ex.getMessage());
            destroyQuietly(process);
            return null;
        } finally {
            destroyQuietly(process);
        }
    }

    private BufferedImage scaleToWidth(BufferedImage source, int targetWidth) {
        if (source.getWidth() == targetWidth) {
            return source;
        }
        int targetHeight =
                Math.max(
                        1,
                        (int)
                                Math.round(
                                        source.getHeight()
                                                * ((double) targetWidth / source.getWidth())));
        BufferedImage resized =
                new BufferedImage(targetWidth, targetHeight, BufferedImage.TYPE_INT_RGB);
        Graphics2D g2d = resized.createGraphics();
        try {
            g2d.setRenderingHint(
                    RenderingHints.KEY_INTERPOLATION, RenderingHints.VALUE_INTERPOLATION_BILINEAR);
            g2d.drawImage(source, 0, 0, targetWidth, targetHeight, null);
        } finally {
            g2d.dispose();
        }
        return resized;
    }

    private void writeJpegAtomically(BufferedImage image, Path outputFile) throws IOException {
        Path parent = outputFile.getParent();
        if (parent != null) {
            Files.createDirectories(parent);
        }
        Path tmpFile = outputFile.resolveSibling(outputFile.getFileName().toString() + ".tmp");
        try {
            Iterator<ImageWriter> writers = ImageIO.getImageWritersByFormatName("jpg");
            if (writers.hasNext()) {
                ImageWriter writer = writers.next();
                try (ImageOutputStream ios = ImageIO.createImageOutputStream(tmpFile.toFile())) {
                    writer.setOutput(ios);
                    ImageWriteParam param = writer.getDefaultWriteParam();
                    if (param.canWriteCompressed()) {
                        param.setCompressionMode(ImageWriteParam.MODE_EXPLICIT);
                        param.setCompressionQuality(JPEG_QUALITY);
                    }
                    writer.write(null, new IIOImage(image, null, null), param);
                } finally {
                    writer.dispose();
                }
            } else {
                ImageIO.write(image, "jpg", tmpFile.toFile());
            }
            Files.move(tmpFile, outputFile, StandardCopyOption.REPLACE_EXISTING);
        } finally {
            Files.deleteIfExists(tmpFile);
        }
    }

    private List<ScannedMovieFile> scanMovieFiles(
            Set<String> allowedExtensions,
            Instant threshold,
            LocalDate targetDate,
            String targetUid,
            Set<String> excludeUids,
            JobContext ctx)
            throws IOException {
        List<ScannedMovieFile> results = new ArrayList<>();
        for (String rawRoot : mediaProperties.getMovieScanRoots()) {
            if (ctx.isCancelled()) {
                break;
            }
            Path localRoot;
            try {
                localRoot = movieStreamService.resolvePathWithMapping(rawRoot);
            } catch (RuntimeException ex) {
                ctx.log("[WARN] ルート解決失敗: " + rawRoot);
                continue;
            }
            if (!Files.isDirectory(localRoot)) {
                ctx.log("[WARN] フォルダにアクセスできません: " + rawRoot);
                continue;
            }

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
                            if (!isAllowedMovie(name, allowedExtensions)) {
                                return FileVisitResult.CONTINUE;
                            }
                            Instant modInstant = attrs.lastModifiedTime().toInstant();
                            LocalDate modDate = modInstant.atZone(TOKYO).toLocalDate();

                            if (targetUid == null) {
                                if (targetDate != null && !modDate.equals(targetDate)) {
                                    return FileVisitResult.CONTINUE;
                                }
                                if (threshold != null && modInstant.isBefore(threshold)) {
                                    return FileVisitResult.CONTINUE;
                                }
                            }

                            String rel = localRoot.relativize(file).toString().replace('\\', '/');
                            String uncPath = AdminMaintenanceService.buildUncPath(rawRoot, rel);
                            String uid = AdminMaintenanceService.sha512Hex(uncPath);

                            if (targetUid != null && !targetUid.equals(uid)) {
                                return FileVisitResult.CONTINUE;
                            }
                            if (excludeUids != null && excludeUids.contains(uid)) {
                                return FileVisitResult.CONTINUE;
                            }

                            results.add(new ScannedMovieFile(uid, name, uncPath, file, modDate));
                            return targetUid != null
                                    ? FileVisitResult.TERMINATE
                                    : FileVisitResult.CONTINUE;
                        }

                        @Override
                        public FileVisitResult visitFileFailed(Path file, IOException exc) {
                            return FileVisitResult.CONTINUE;
                        }
                    });
        }
        return results;
    }

    private Path resolveWritableThumbnailsDir() throws IOException {
        Path dir = movieStreamService.resolvePathWithMapping(mediaProperties.getThumbnailsDir());
        if (!Files.exists(dir)) {
            try {
                Files.createDirectories(dir);
            } catch (IOException ex) {
                throw new ResourceNotFoundException(
                        "サムネイル出力先フォルダを作成できません: " + mediaProperties.getThumbnailsDir());
            }
        }
        if (!Files.isDirectory(dir)) {
            throw new ResourceNotFoundException(
                    "サムネイル出力先がフォルダではありません: " + mediaProperties.getThumbnailsDir());
        }
        return dir;
    }

    NormalizedMovieRegisterParams validateMovieRegisterParams(MovieRegisterJobRequest request) {
        String mode =
                (request == null || request.mode() == null || request.mode().isBlank())
                        ? "days"
                        : request.mode().trim();
        int days = (request != null && request.days() != null) ? request.days() : 1;
        LocalDate targetDate = null;
        String targetUid = null;

        if ("day".equals(mode)) {
            targetDate = parseIsoDate(request != null ? request.day() : null);
        } else if ("uid".equals(mode)) {
            if (request == null || request.uid() == null || request.uid().isBlank()) {
                throw new InvalidRangeException("mode=uid の場合は対象 UID を指定してください。");
            }
            targetUid = request.uid().trim();
        }
        return new NormalizedMovieRegisterParams(mode, days, targetDate, targetUid);
    }

    NormalizedThumbnailParams validateThumbnailParams(ThumbnailGenerateJobRequest request) {
        String mode =
                (request == null || request.mode() == null || request.mode().isBlank())
                        ? "missing"
                        : request.mode().trim();
        int days = (request != null && request.days() != null) ? request.days() : 1;
        boolean overwrite = request != null && Boolean.TRUE.equals(request.overwrite());
        LocalDate targetDate = null;
        String targetUid = null;

        if ("day".equals(mode)) {
            targetDate = parseIsoDate(request != null ? request.day() : null);
        } else if ("uid".equals(mode)) {
            if (request == null || request.uid() == null || request.uid().isBlank()) {
                throw new InvalidRangeException("mode=uid の場合は対象 UID を指定してください。");
            }
            targetUid = request.uid().trim();
            overwrite = true;
        }
        return new NormalizedThumbnailParams(mode, days, targetDate, targetUid, overwrite);
    }

    private LocalDate parseIsoDate(String rawDate) {
        if (rawDate == null || rawDate.isBlank()) {
            throw new InvalidRangeException("mode=day の場合は day (YYYY-MM-DD) を指定してください。");
        }
        try {
            return LocalDate.parse(rawDate.trim(), DateTimeFormatter.ISO_LOCAL_DATE);
        } catch (DateTimeParseException ex) {
            throw new InvalidRangeException("day は YYYY-MM-DD 形式で指定してください。");
        }
    }

    private Map<String, Object> buildMovieRegisterSummary(
            int scannedFiles, int inserted, int updated, int failed) {
        Map<String, Object> summary = new LinkedHashMap<>();
        summary.put("scannedFiles", scannedFiles);
        summary.put("inserted", inserted);
        summary.put("updated", updated);
        summary.put("failed", failed);
        return summary;
    }

    private Map<String, Object> buildThumbnailSummary(
            int targetFiles, int created, int skipped, int failed) {
        Map<String, Object> summary = new LinkedHashMap<>();
        summary.put("targetThumbnails", targetFiles);
        summary.put("createdThumbnails", created);
        summary.put("skippedThumbnails", skipped);
        summary.put("failedThumbnails", failed);
        return summary;
    }

    private boolean isIgnoredDir(String name) {
        String lower = name.toLowerCase(Locale.ROOT);
        return lower.startsWith(".") || IGNORED_DIRS.contains(lower);
    }

    private boolean isAllowedMovie(String name, Set<String> allowedExtensions) {
        String lower = name.toLowerCase(Locale.ROOT);
        if (lower.startsWith(".")) {
            return false;
        }
        int dot = lower.lastIndexOf('.');
        if (dot < 0 || dot == lower.length() - 1) {
            return false;
        }
        return allowedExtensions.contains(lower.substring(dot + 1));
    }

    private byte[] readAllBytesNoThrow(InputStream in) {
        try (InputStream stream = in) {
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] buf = new byte[8192];
            int n;
            while ((n = stream.read(buf)) != -1) {
                out.write(buf, 0, n);
            }
            return out.toByteArray();
        } catch (IOException ex) {
            return new byte[0];
        }
    }

    private void destroyQuietly(Process process) {
        if (process != null && process.isAlive()) {
            process.destroyForcibly();
        }
    }

    record NormalizedMovieRegisterParams(String mode, int days, LocalDate targetDate, String uid) {}

    record NormalizedThumbnailParams(
            String mode, int days, LocalDate targetDate, String uid, boolean overwrite) {}

    private record ScannedMovieFile(
            String uid, String fileName, String uncPath, Path localFile, LocalDate modifiedDate) {}

    private record ThumbnailTarget(String uid, String fileName, Path localFile) {}
}
