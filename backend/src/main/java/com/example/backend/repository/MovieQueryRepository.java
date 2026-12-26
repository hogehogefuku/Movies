package com.example.backend.repository;

import com.example.backend.dto.MovieResponse;
import com.example.backend.dto.MovieSearchCriteria;
import java.util.Optional;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;

public interface MovieQueryRepository {

    Page<MovieResponse> search(
            MovieSearchCriteria criteria,
            Pageable pageable,
            String sortField,
            Sort.Direction direction);

    Optional<MovieResponse> findDetailById(Long id);

    Optional<MovieResponse> findDetailByUid(String uid);
}
