package com.example.backend.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.SequenceGenerator;
import jakarta.persistence.Table;
import java.time.LocalDate;

@Entity
@Table(name = "picture_info")
public class PictureInfo {

    @Id
    @GeneratedValue(strategy = GenerationType.SEQUENCE, generator = "picture_mst_id_seq")
    @SequenceGenerator(
            name = "picture_mst_id_seq",
            sequenceName = "picture_mst_id_seq",
            allocationSize = 1)
    @Column(name = "id", nullable = false)
    private Long id;

    @Column(name = "uid", nullable = false, unique = true, length = 128)
    private String uid;

    @Column(name = "title", nullable = false, length = 2056)
    private String title;

    @Column(name = "path", nullable = false, length = 2056)
    private String path;

    @Column(name = "relative_path", nullable = false, length = 2056)
    private String relativePath;

    @Column(name = "cover_image", length = 2056)
    private String coverImage;

    @Column(name = "page_count", nullable = false)
    private Integer pageCount;

    @Column(name = "createdate")
    private LocalDate createdate;

    protected PictureInfo() {
        // JPA default constructor
    }

    public PictureInfo(
            String uid,
            String title,
            String path,
            String relativePath,
            String coverImage,
            Integer pageCount,
            LocalDate createdate) {
        this.uid = uid;
        this.title = title;
        this.path = path;
        this.relativePath = relativePath;
        this.coverImage = coverImage;
        this.pageCount = pageCount;
        this.createdate = createdate;
    }

    public Long getId() {
        return id;
    }

    public String getUid() {
        return uid;
    }

    public String getTitle() {
        return title;
    }

    public String getPath() {
        return path;
    }

    public String getRelativePath() {
        return relativePath;
    }

    public String getCoverImage() {
        return coverImage;
    }

    public Integer getPageCount() {
        return pageCount;
    }

    public LocalDate getCreatedate() {
        return createdate;
    }

    public void updateCoverImage(String nextCoverImage) {
        this.coverImage = nextCoverImage;
    }

    public void updateMetadata(
            String nextTitle,
            String nextPath,
            String nextRelativePath,
            String nextCoverImage,
            Integer nextPageCount,
            LocalDate nextCreatedate) {
        this.title = nextTitle;
        this.path = nextPath;
        this.relativePath = nextRelativePath;
        this.coverImage = nextCoverImage;
        this.pageCount = nextPageCount;
        this.createdate = nextCreatedate;
    }
}
