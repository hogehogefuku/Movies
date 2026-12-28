package com.example.backend.service;

import com.example.backend.config.MediaProperties;
import com.example.backend.dto.PictureBrowseResponse;
import com.example.backend.dto.PictureBrowseResponse.BreadcrumbItem;
import com.example.backend.dto.PictureBrowseResponse.PictureFolderItem;
import com.example.backend.dto.PictureBrowseResponse.PictureImageItem;
import com.example.backend.dto.PicturePagesResponse;
import com.example.backend.dto.PicturePagesResponse.PicturePageItem;
import com.example.backend.dto.PictureResponse;
import com.example.backend.dto.PictureStatsRequest;
import com.example.backend.entity.PictureInfo;
import com.example.backend.entity.PictureStats;
import com.example.backend.exception.InvalidRangeException;
import com.example.backend.exception.ResourceNotFoundException;
import com.example.backend.exception.UnsupportedMediaFormatException;
import com.example.backend.repository.PictureInfoRepository;
import com.example.backend.repository.PictureStatsRepository;
import java.awt.Graphics2D;
import java.awt.RenderingHints;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.stream.Stream;
import javax.imageio.ImageIO;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.core.io.FileSystemResource;
import org.springframework.core.io.Resource;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class PictureService {

    private static final Logger LOG = LoggerFactory.getLogger(PictureService.class);
    private static final long THUMBNAIL_MIN_BYTES = 150L * 1024L;
    private static final Set<String> RESIZABLE_EXTENSIONS = Set.of("jpg", "jpeg", "png", "bmp");
    private static final Map<String, MediaType> EXTENSION_MEDIA_TYPES =
            Map.of(
                    "jpg", MediaType.IMAGE_JPEG,
                    "jpeg", MediaType.IMAGE_JPEG,
                    "png", MediaType.IMAGE_PNG,
                    "gif", MediaType.IMAGE_GIF,
                    "webp", MediaType.valueOf("image/webp"),
                    "bmp", MediaType.valueOf("image/bmp"));

    private final PictureInfoRepository pictureInfoRepository;
    private final PictureStatsRepository pictureStatsRepository;
    private final MovieStreamService movieStreamService;
    private final MediaProperties mediaProperties;

    public PictureService(
            PictureInfoRepository pictureInfoRepository,
            PictureStatsRepository pictureStatsRepository,
            MovieStreamService movieStreamService,
            MediaProperties mediaProperties) {
        this.pictureInfoRepository = pictureInfoRepository;
        this.pictureStatsRepository = pictureStatsRepository;
        this.movieStreamService = movieStreamService;
        this.mediaProperties = mediaProperties;
    }

    @Transactional(readOnly = true)
    public List<PictureResponse> findAll() {
        return pictureInfoRepository.findAllWithStats();
    }

    @Transactional(readOnly = true)
    public PicturePagesResponse getPages(Long id, boolean includeAll) {
        PictureInfo info =
                pictureInfoRepository
                        .findById(id)
                        .orElseThrow(
                                () -> new ResourceNotFoundException("指定された静止画作品が見つかりません。id=" + id));
        PictureStats stats = pictureStatsRepository.findById(info.getUid()).orElse(null);

        List<PictureImageItem> allImages = listDirectImages(info.getRelativePath());
        int totalPages = allImages.size();
        int rawStart = stats != null && stats.getStartPage() != null ? stats.getStartPage() : 1;
        Integer rawEnd = stats != null ? stats.getEndPage() : null;

        int effectiveStart = totalPages == 0 ? 1 : Math.max(1, Math.min(rawStart, totalPages));
        int effectiveEnd =
                totalPages == 0
                        ? 0
                        : (rawEnd == null
                                ? totalPages
                                : Math.max(effectiveStart, Math.min(rawEnd, totalPages)));

        List<PicturePageItem> pages = new ArrayList<>();
        for (int i = 0; i < allImages.size(); i++) {
            int pageNumber = i + 1;
            boolean inRange = pageNumber >= effectiveStart && pageNumber <= effectiveEnd;
            if (includeAll || inRange) {
                PictureImageItem img = allImages.get(i);
                pages.add(
                        new PicturePageItem(
                                pageNumber,
                                img.name(),
                                img.path(),
                                img.sizeBytes(),
                                img.extension(),
                                inRange));
            }
        }
        return new PicturePagesResponse(id, totalPages, effectiveStart, effectiveEnd, pages);
    }

    @Transactional
    public PictureResponse upsertStats(String uid, PictureStatsRequest request) {
        PictureInfo info =
                pictureInfoRepository
                        .findByUid(uid)
                        .orElseThrow(
                                () ->
                                        new ResourceNotFoundException(
                                                "指定された静止画作品が見つかりません。uid=" + uid));

        int startPage = request.startPage();
        Integer endPage = request.endPage();
        if (endPage != null && endPage < startPage) {
            throw new InvalidRangeException("終了ページは開始ページ以上で指定してください。");
        }
        int knownTotal = info.getPageCount() != null ? info.getPageCount() : 0;
        if (knownTotal > 0 && startPage > knownTotal) {
            throw new InvalidRangeException("開始ページは総ページ数（" + knownTotal + "）以下で指定してください。");
        }
        if (knownTotal > 0 && endPage != null && endPage > knownTotal) {
            throw new InvalidRangeException("終了ページは総ページ数（" + knownTotal + "）以下で指定してください。");
        }

        String normalizedAuthor = normalizeOptionalText(request.author());
        String normalizedKeywords = normalizeOptionalText(request.keywords());

        PictureStats stats = pictureStatsRepository.findById(uid).orElse(null);
        if (stats == null) {
            int accessCount = request.accessCount() != null ? request.accessCount() : 0;
            stats =
                    new PictureStats(
                            uid,
                            normalizedAuthor,
                            accessCount,
                            request.favoriteLevel(),
                            normalizedKeywords,
                            startPage,
                            endPage);
        } else {
            int accessCount =
                    request.accessCount() != null ? request.accessCount() : stats.getAccessCount();
            stats.update(
                    normalizedAuthor,
                    accessCount,
                    request.favoriteLevel(),
                    normalizedKeywords,
                    startPage,
                    endPage);
        }
        PictureStats saved = pictureStatsRepository.save(stats);

        // Update album cover to match startPage image when NAS folder is accessible
        tryUpdateCoverForStartPage(info, startPage);

        return toResponse(info, saved);
    }

    @Transactional
    public PictureResponse incrementAccessCount(String uid) {
        PictureInfo info =
                pictureInfoRepository
                        .findByUid(uid)
                        .orElseThrow(
                                () ->
                                        new ResourceNotFoundException(
                                                "指定された静止画作品が見つかりません。uid=" + uid));

        PictureStats stats = pictureStatsRepository.findById(uid).orElse(null);
        if (stats == null) {
            stats = new PictureStats(uid, null, 1, 0, null, 1, null);
        } else {
            stats.incrementAccessCount();
        }
        PictureStats saved = pictureStatsRepository.save(stats);
        return toResponse(info, saved);
    }

    public PictureBrowseResponse browse(String relativePath) {
        Path rootDir = resolvePicturesRoot();
        String normalizedRel = normalizeRelativePath(relativePath);
        Path targetDir = resolveSafeChild(rootDir, normalizedRel);
        if (!Files.isDirectory(targetDir)) {
            throw new ResourceNotFoundException("指定された静止画フォルダが見つかりません。");
        }

        List<PictureFolderItem> folders = new ArrayList<>();
        List<PictureImageItem> images = new ArrayList<>();

        try (Stream<Path> entries = Files.list(targetDir)) {
            entries.forEach(
                    entry -> {
                        String name = entry.getFileName().toString();
                        if (isIgnoredEntry(name)) {
                            return;
                        }
                        if (Files.isDirectory(entry)) {
                            folders.add(buildFolderItem(rootDir, entry));
                        } else if (Files.isRegularFile(entry)) {
                            String ext = extractExtension(name);
                            if (EXTENSION_MEDIA_TYPES.containsKey(ext)) {
                                images.add(buildImageItem(rootDir, entry, ext));
                            }
                        }
                    });
        } catch (IOException ex) {
            throw new ResourceNotFoundException("静止画フォルダの読み取りに失敗しました。マウント設定を確認してください。");
        }

        folders.sort((a, b) -> compareNatural(a.name(), b.name()));
        images.sort((a, b) -> compareNatural(a.name(), b.name()));

        return new PictureBrowseResponse(
                normalizedRel, buildBreadcrumbs(normalizedRel), folders, images);
    }

    public PictureFileResult getImageFile(String relativePath, boolean thumbnail) {
        Path rootDir = resolvePicturesRoot();
        String normalizedRel = normalizeRelativePath(relativePath);
        if (normalizedRel.isEmpty()) {
            throw new ResourceNotFoundException("画像ファイルのパスが指定されていません。");
        }

        Path imagePath = resolveSafeChild(rootDir, normalizedRel);
        if (!Files.isRegularFile(imagePath) || !Files.isReadable(imagePath)) {
            throw new ResourceNotFoundException("指定された画像ファイルが見つかりません。");
        }

        String ext = extractExtension(imagePath.getFileName().toString());
        MediaType mediaType = EXTENSION_MEDIA_TYPES.get(ext);
        if (mediaType == null) {
            throw new UnsupportedMediaFormatException("対応していない画像形式です。");
        }

        if (thumbnail && RESIZABLE_EXTENSIONS.contains(ext) && isLargerThanThreshold(imagePath)) {
            byte[] resized =
                    generateJpegThumbnail(imagePath, mediaProperties.getPictureThumbnailMaxSize());
            if (resized != null) {
                return new PictureFileResult(new ByteArrayResource(resized), MediaType.IMAGE_JPEG);
            }
        }

        return new PictureFileResult(new FileSystemResource(imagePath), mediaType);
    }

    private void tryUpdateCoverForStartPage(PictureInfo info, int startPage) {
        try {
            List<PictureImageItem> allImages = listDirectImages(info.getRelativePath());
            if (!allImages.isEmpty()) {
                int idx = Math.max(0, Math.min(startPage - 1, allImages.size() - 1));
                info.updateCoverImage(allImages.get(idx).path());
                pictureInfoRepository.save(info);
            }
        } catch (RuntimeException ex) {
            LOG.debug("Skipped cover image update for uid={}: {}", info.getUid(), ex.getMessage());
        }
    }

    private List<PictureImageItem> listDirectImages(String relativePath) {
        Path rootDir = resolvePicturesRoot();
        String normalizedRel = normalizeRelativePath(relativePath);
        Path targetDir = resolveSafeChild(rootDir, normalizedRel);
        if (!Files.isDirectory(targetDir)) {
            throw new ResourceNotFoundException("指定された静止画フォルダが見つかりません。");
        }
        List<PictureImageItem> images = new ArrayList<>();
        try (Stream<Path> entries = Files.list(targetDir)) {
            entries.filter(Files::isRegularFile)
                    .forEach(
                            entry -> {
                                String name = entry.getFileName().toString();
                                if (isIgnoredEntry(name)) {
                                    return;
                                }
                                String ext = extractExtension(name);
                                if (EXTENSION_MEDIA_TYPES.containsKey(ext)) {
                                    images.add(buildImageItem(rootDir, entry, ext));
                                }
                            });
        } catch (IOException ex) {
            throw new ResourceNotFoundException("静止画フォルダの読み取りに失敗しました。マウント設定を確認してください。");
        }
        images.sort((a, b) -> compareNatural(a.name(), b.name()));
        return images;
    }

    private PictureResponse toResponse(PictureInfo info, PictureStats stats) {
        return new PictureResponse(
                info.getId(),
                info.getUid(),
                info.getTitle(),
                info.getPath(),
                info.getRelativePath(),
                info.getCoverImage(),
                info.getPageCount(),
                info.getCreatedate(),
                stats != null ? stats.getAuthor() : null,
                stats != null && stats.getAccessCount() != null ? stats.getAccessCount() : 0,
                stats != null && stats.getFavoriteLevel() != null ? stats.getFavoriteLevel() : 0,
                stats != null ? stats.getKeywords() : null,
                stats != null && stats.getStartPage() != null ? stats.getStartPage() : 1,
                stats != null ? stats.getEndPage() : null,
                stats != null);
    }

    private String normalizeOptionalText(String value) {
        if (value == null || value.isBlank()) {
            return null;
        }
        return value.trim();
    }

    private Path resolvePicturesRoot() {
        Path rootDir = movieStreamService.resolveDirectoryPath(mediaProperties.getPicturesRoot());
        if (!Files.isDirectory(rootDir)) {
            throw new ResourceNotFoundException("静止画ルートフォルダが見つかりません。NAS マウント設定を確認してください。");
        }
        return rootDir;
    }

    String normalizeRelativePath(String rawPath) {
        if (rawPath == null || rawPath.isBlank()) {
            return "";
        }
        String unified = rawPath.trim().replace('\\', '/');
        if (unified.contains("\0") || unified.contains(":")) {
            throw new ResourceNotFoundException("不正なパスが指定されました。");
        }
        List<String> segments = new ArrayList<>();
        for (String part : unified.split("/")) {
            if (part.isEmpty() || ".".equals(part)) {
                continue;
            }
            if ("..".equals(part)) {
                throw new ResourceNotFoundException("不正なパス（親ディレクトリ参照）が指定されました。");
            }
            segments.add(part);
        }
        return String.join("/", segments);
    }

    private Path resolveSafeChild(Path rootDir, String normalizedRelativePath) {
        if (normalizedRelativePath.isEmpty()) {
            return rootDir;
        }
        Path resolved = rootDir.resolve(normalizedRelativePath).normalize();
        if (!resolved.startsWith(rootDir)) {
            throw new ResourceNotFoundException("不正なパスが指定されました。");
        }
        return resolved;
    }

    private PictureFolderItem buildFolderItem(Path rootDir, Path folderPath) {
        int imageCount = 0;
        int subfolderCount = 0;
        String coverImagePath = null;
        Path firstSubfolder = null;

        try (Stream<Path> children = Files.list(folderPath)) {
            List<Path> sortedChildren =
                    children.filter(p -> !isIgnoredEntry(p.getFileName().toString()))
                            .sorted(
                                    (a, b) ->
                                            compareNatural(
                                                    a.getFileName().toString(),
                                                    b.getFileName().toString()))
                            .toList();
            for (Path child : sortedChildren) {
                if (Files.isDirectory(child)) {
                    subfolderCount++;
                    if (firstSubfolder == null) {
                        firstSubfolder = child;
                    }
                } else if (Files.isRegularFile(child)) {
                    String ext = extractExtension(child.getFileName().toString());
                    if (EXTENSION_MEDIA_TYPES.containsKey(ext)) {
                        imageCount++;
                        if (coverImagePath == null) {
                            coverImagePath = toRelativeWebPath(rootDir, child);
                        }
                    }
                }
            }
        } catch (IOException ex) {
            LOG.debug("Failed to inspect folder {}: {}", folderPath.getFileName(), ex.getMessage());
        }

        if (coverImagePath == null && firstSubfolder != null) {
            coverImagePath = findFirstDirectImage(rootDir, firstSubfolder);
        }

        return new PictureFolderItem(
                folderPath.getFileName().toString(),
                toRelativeWebPath(rootDir, folderPath),
                imageCount,
                subfolderCount,
                coverImagePath,
                safeLastModified(folderPath));
    }

    private String findFirstDirectImage(Path rootDir, Path dir) {
        try (Stream<Path> children = Files.list(dir)) {
            return children.filter(Files::isRegularFile)
                    .filter(p -> !isIgnoredEntry(p.getFileName().toString()))
                    .filter(
                            p ->
                                    EXTENSION_MEDIA_TYPES.containsKey(
                                            extractExtension(p.getFileName().toString())))
                    .sorted(
                            (a, b) ->
                                    compareNatural(
                                            a.getFileName().toString(), b.getFileName().toString()))
                    .findFirst()
                    .map(p -> toRelativeWebPath(rootDir, p))
                    .orElse(null);
        } catch (IOException ex) {
            return null;
        }
    }

    private PictureImageItem buildImageItem(Path rootDir, Path filePath, String ext) {
        long size = 0L;
        try {
            size = Files.size(filePath);
        } catch (IOException ex) {
            LOG.debug("Failed to read file size: {}", ex.getMessage());
        }
        return new PictureImageItem(
                filePath.getFileName().toString(),
                toRelativeWebPath(rootDir, filePath),
                size,
                safeLastModified(filePath),
                ext);
    }

    private List<BreadcrumbItem> buildBreadcrumbs(String normalizedRel) {
        List<BreadcrumbItem> items = new ArrayList<>();
        items.add(new BreadcrumbItem("Pictures", ""));
        if (normalizedRel.isEmpty()) {
            return items;
        }
        StringBuilder acc = new StringBuilder();
        for (String segment : normalizedRel.split("/")) {
            if (!acc.isEmpty()) {
                acc.append('/');
            }
            acc.append(segment);
            items.add(new BreadcrumbItem(segment, acc.toString()));
        }
        return items;
    }

    byte[] generateJpegThumbnail(Path imagePath, int maxDimension) {
        try {
            BufferedImage source = ImageIO.read(imagePath.toFile());
            if (source == null || source.getWidth() <= 0 || source.getHeight() <= 0) {
                return null;
            }
            int srcW = source.getWidth();
            int srcH = source.getHeight();
            if (srcW <= maxDimension && srcH <= maxDimension) {
                return null;
            }
            double scale = Math.min((double) maxDimension / srcW, (double) maxDimension / srcH);
            int targetW = Math.max(1, (int) Math.round(srcW * scale));
            int targetH = Math.max(1, (int) Math.round(srcH * scale));

            BufferedImage resized = new BufferedImage(targetW, targetH, BufferedImage.TYPE_INT_RGB);
            Graphics2D g2d = resized.createGraphics();
            try {
                g2d.setRenderingHint(
                        RenderingHints.KEY_INTERPOLATION,
                        RenderingHints.VALUE_INTERPOLATION_BILINEAR);
                g2d.setRenderingHint(
                        RenderingHints.KEY_RENDERING, RenderingHints.VALUE_RENDER_QUALITY);
                g2d.drawImage(source, 0, 0, targetW, targetH, null);
            } finally {
                g2d.dispose();
            }

            ByteArrayOutputStream out = new ByteArrayOutputStream();
            if (!ImageIO.write(resized, "jpg", out)) {
                return null;
            }
            return out.toByteArray();
        } catch (Exception ex) {
            LOG.debug(
                    "Thumbnail generation skipped for {}: {}",
                    imagePath.getFileName(),
                    ex.getMessage());
            return null;
        }
    }

    static int compareNatural(String a, String b) {
        int ia = 0;
        int ib = 0;
        int lenA = a.length();
        int lenB = b.length();
        while (ia < lenA && ib < lenB) {
            char ca = a.charAt(ia);
            char cb = b.charAt(ib);
            if (Character.isDigit(ca) && Character.isDigit(cb)) {
                int startA = ia;
                while (ia < lenA && Character.isDigit(a.charAt(ia))) {
                    ia++;
                }
                int startB = ib;
                while (ib < lenB && Character.isDigit(b.charAt(ib))) {
                    ib++;
                }
                String numA = stripLeadingZeros(a.substring(startA, ia));
                String numB = stripLeadingZeros(b.substring(startB, ib));
                int lenCmp = Integer.compare(numA.length(), numB.length());
                if (lenCmp != 0) {
                    return lenCmp;
                }
                int valCmp = numA.compareTo(numB);
                if (valCmp != 0) {
                    return valCmp;
                }
            } else {
                int charCmp =
                        Character.compare(Character.toLowerCase(ca), Character.toLowerCase(cb));
                if (charCmp != 0) {
                    return charCmp;
                }
                ia++;
                ib++;
            }
        }
        return Comparator.<Integer>naturalOrder().compare(lenA - ia, lenB - ib);
    }

    private static String stripLeadingZeros(String digits) {
        int idx = 0;
        while (idx < digits.length() - 1 && digits.charAt(idx) == '0') {
            idx++;
        }
        return digits.substring(idx);
    }

    private boolean isLargerThanThreshold(Path imagePath) {
        try {
            return Files.size(imagePath) >= THUMBNAIL_MIN_BYTES;
        } catch (IOException ex) {
            return false;
        }
    }

    private boolean isIgnoredEntry(String fileName) {
        String lower = fileName.toLowerCase(Locale.ROOT);
        return lower.startsWith(".")
                || lower.equals("thumbs.db")
                || lower.equals("desktop.ini")
                || lower.equals("@eadir")
                || lower.equals("#recycle");
    }

    private String extractExtension(String fileName) {
        int dot = fileName.lastIndexOf('.');
        if (dot < 0 || dot == fileName.length() - 1) {
            return "";
        }
        return fileName.substring(dot + 1).toLowerCase(Locale.ROOT);
    }

    private String toRelativeWebPath(Path rootDir, Path target) {
        return rootDir.relativize(target).toString().replace('\\', '/');
    }

    private Instant safeLastModified(Path path) {
        try {
            return Files.getLastModifiedTime(path).toInstant();
        } catch (IOException ex) {
            return null;
        }
    }

    public record PictureFileResult(Resource resource, MediaType contentType) {}
}
