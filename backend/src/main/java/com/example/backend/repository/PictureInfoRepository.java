package com.example.backend.repository;

import com.example.backend.dto.PictureResponse;
import com.example.backend.entity.PictureInfo;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface PictureInfoRepository extends JpaRepository<PictureInfo, Long> {

    Optional<PictureInfo> findByUid(String uid);

    @Modifying
    @Query("DELETE FROM PictureInfo p WHERE p.uid IN :uids")
    int deleteByUidIn(@Param("uids") Collection<String> uids);

    @Query(
            """
            SELECT new com.example.backend.dto.PictureResponse(
                p.id,
                p.uid,
                p.title,
                p.path,
                p.relativePath,
                p.coverImage,
                p.pageCount,
                p.createdate,
                s.author,
                COALESCE(s.accessCount, 0),
                COALESCE(s.favoriteLevel, 0),
                s.keywords,
                COALESCE(s.startPage, 1),
                s.endPage,
                CASE WHEN s.uid IS NOT NULL THEN true ELSE false END
            )
            FROM PictureInfo p
            LEFT JOIN PictureStats s ON p.uid = s.uid
            ORDER BY p.id DESC
            """)
    List<PictureResponse> findAllWithStats();
}
