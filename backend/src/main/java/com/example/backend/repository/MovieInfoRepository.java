package com.example.backend.repository;

import com.example.backend.entity.MovieInfo;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;

public interface MovieInfoRepository extends JpaRepository<MovieInfo, Long>, MovieQueryRepository {

    Optional<MovieInfo> findByUid(String uid);

    boolean existsByUid(String uid);
}
