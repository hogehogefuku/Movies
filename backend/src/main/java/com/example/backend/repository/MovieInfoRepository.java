package com.example.backend.repository;

import com.example.backend.entity.MovieInfo;
import java.util.Collection;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface MovieInfoRepository extends JpaRepository<MovieInfo, Long>, MovieQueryRepository {

    Optional<MovieInfo> findByUid(String uid);

    boolean existsByUid(String uid);

    @Modifying
    @Query("DELETE FROM MovieInfo m WHERE m.uid IN :uids")
    int deleteByUidIn(@Param("uids") Collection<String> uids);
}
