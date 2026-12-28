package com.example.backend.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

@Entity
@Table(name = "picture_stats")
public class PictureStats {

    @Id
    @Column(name = "uid", nullable = false, length = 128)
    private String uid;

    @Column(name = "author", length = 255)
    private String author;

    @Column(name = "access_count", nullable = false)
    private Integer accessCount;

    @Column(name = "favorite_level", nullable = false)
    private Integer favoriteLevel;

    @Column(name = "keywords", columnDefinition = "text")
    private String keywords;

    @Column(name = "start_page", nullable = false)
    private Integer startPage;

    @Column(name = "end_page")
    private Integer endPage;

    protected PictureStats() {
        // JPA default constructor
    }

    public PictureStats(
            String uid,
            String author,
            Integer accessCount,
            Integer favoriteLevel,
            String keywords,
            Integer startPage,
            Integer endPage) {
        this.uid = uid;
        this.author = author;
        this.accessCount = accessCount;
        this.favoriteLevel = favoriteLevel;
        this.keywords = keywords;
        this.startPage = startPage;
        this.endPage = endPage;
    }

    public String getUid() {
        return uid;
    }

    public String getAuthor() {
        return author;
    }

    public Integer getAccessCount() {
        return accessCount;
    }

    public Integer getFavoriteLevel() {
        return favoriteLevel;
    }

    public String getKeywords() {
        return keywords;
    }

    public Integer getStartPage() {
        return startPage;
    }

    public Integer getEndPage() {
        return endPage;
    }

    public void update(
            String author,
            Integer accessCount,
            Integer favoriteLevel,
            String keywords,
            Integer startPage,
            Integer endPage) {
        this.author = author;
        this.accessCount = accessCount;
        this.favoriteLevel = favoriteLevel;
        this.keywords = keywords;
        this.startPage = startPage;
        this.endPage = endPage;
    }

    public void incrementAccessCount() {
        this.accessCount = (this.accessCount == null ? 0 : this.accessCount) + 1;
    }
}
