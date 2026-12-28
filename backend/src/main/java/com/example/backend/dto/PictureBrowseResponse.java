package com.example.backend.dto;

import java.time.Instant;
import java.util.List;

public record PictureBrowseResponse(
        String currentPath,
        List<BreadcrumbItem> breadcrumbs,
        List<PictureFolderItem> folders,
        List<PictureImageItem> images) {

    public record BreadcrumbItem(String name, String path) {}

    public record PictureFolderItem(
            String name,
            String path,
            int imageCount,
            int subfolderCount,
            String coverImagePath,
            Instant lastModified) {}

    public record PictureImageItem(
            String name, String path, long sizeBytes, Instant lastModified, String extension) {}
}
