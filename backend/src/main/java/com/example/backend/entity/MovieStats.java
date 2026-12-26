package com.example.backend.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

@Entity
@Table(name = "movie_stats")
public class MovieStats {

    @Id
    @Column(name = "uid", nullable = false, length = 128)
    private String uid;

    @Column(name = "access_count", nullable = false)
    private Integer accessCount;

    @Column(name = "favorite_level", nullable = false)
    private Integer favoriteLevel;

    @Column(name = "keywords", columnDefinition = "text")
    private String keywords;

    protected MovieStats() {
        // JPA default constructor
    }

    public MovieStats(String uid, Integer accessCount, Integer favoriteLevel, String keywords) {
        this.uid = uid;
        this.accessCount = accessCount;
        this.favoriteLevel = favoriteLevel;
        this.keywords = keywords;
    }

    public String getUid() {
        return uid;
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

    public void update(Integer accessCount, Integer favoriteLevel, String keywords) {
        this.accessCount = accessCount;
        this.favoriteLevel = favoriteLevel;
        this.keywords = keywords;
    }

    public void incrementAccessCount() {
        this.accessCount = (this.accessCount == null ? 0 : this.accessCount) + 1;
    }
}
