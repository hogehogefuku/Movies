package com.example.backend.repository;

import com.example.backend.entity.MovieStats;
import org.springframework.data.jpa.repository.JpaRepository;

public interface MovieStatsRepository extends JpaRepository<MovieStats, String> {}
