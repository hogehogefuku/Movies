package com.example.backend.dto;

import java.util.List;

public record PicturePagesResponse(
        Long pictureId, int totalPages, int startPage, int endPage, List<PicturePageItem> pages) {

    public record PicturePageItem(
            int pageNumber,
            String name,
            String path,
            long sizeBytes,
            String extension,
            boolean inRange) {}
}
