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
@Table(name = "movieinfo")
public class MovieInfo {

    @Id
    @GeneratedValue(strategy = GenerationType.SEQUENCE, generator = "movie_mst_id_seq")
    @SequenceGenerator(
            name = "movie_mst_id_seq",
            sequenceName = "movie_mst_id_seq",
            allocationSize = 1)
    @Column(name = "id", nullable = false)
    private Long id;

    @Column(name = "uid", nullable = false, unique = true, length = 128)
    private String uid;

    @Column(name = "title", nullable = false, length = 2056)
    private String title;

    @Column(name = "path", length = 2056)
    private String path;

    @Column(name = "createdate")
    private LocalDate createdate;

    @Column(name = "uncensored_flag", nullable = false)
    private Integer uncensoredFlag;

    @Column(name = "mosaic_removal_flag", nullable = false)
    private Integer mosaicRemovalFlag;

    @Column(name = "duration")
    private Integer duration;

    protected MovieInfo() {
        // JPA default constructor
    }

    public MovieInfo(
            String uid,
            String title,
            String path,
            LocalDate createdate,
            Integer uncensoredFlag,
            Integer mosaicRemovalFlag,
            Integer duration) {
        this.uid = uid;
        this.title = title;
        this.path = path;
        this.createdate = createdate;
        this.uncensoredFlag = uncensoredFlag;
        this.mosaicRemovalFlag = mosaicRemovalFlag;
        this.duration = duration;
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

    public LocalDate getCreatedate() {
        return createdate;
    }

    public Integer getUncensoredFlag() {
        return uncensoredFlag;
    }

    public Integer getMosaicRemovalFlag() {
        return mosaicRemovalFlag;
    }

    public Integer getDuration() {
        return duration;
    }

    public void update(
            String title,
            String path,
            LocalDate createdate,
            Integer uncensoredFlag,
            Integer mosaicRemovalFlag,
            Integer duration) {
        this.title = title;
        this.path = path;
        this.createdate = createdate;
        this.uncensoredFlag = uncensoredFlag;
        this.mosaicRemovalFlag = mosaicRemovalFlag;
        this.duration = duration;
    }
}
