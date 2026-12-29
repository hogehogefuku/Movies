package com.example.backend.repository;

import com.example.backend.entity.MovieStats;
import java.util.Collection;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface MovieStatsRepository extends JpaRepository<MovieStats, String> {

    @Modifying
    @Query("DELETE FROM MovieStats s WHERE s.uid IN :uids")
    int deleteByUidIn(@Param("uids") Collection<String> uids);
}
