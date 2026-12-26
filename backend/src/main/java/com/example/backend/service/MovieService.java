package com.example.backend.service;

import com.example.backend.dto.MovieCreateRequest;
import com.example.backend.dto.MovieResponse;
import com.example.backend.dto.MovieSearchCriteria;
import com.example.backend.dto.MovieStatsRequest;
import com.example.backend.dto.MovieUpdateRequest;
import com.example.backend.dto.PageResponse;
import com.example.backend.entity.MovieInfo;
import com.example.backend.entity.MovieStats;
import com.example.backend.exception.ConflictException;
import com.example.backend.exception.InvalidRangeException;
import com.example.backend.exception.InvalidSortException;
import com.example.backend.exception.ResourceNotFoundException;
import com.example.backend.repository.MovieInfoRepository;
import com.example.backend.repository.MovieStatsRepository;
import java.time.Clock;
import java.time.LocalDate;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class MovieService {

    private static final Set<String> ALLOWED_SORT_FIELDS =
            Set.of("id", "uid", "title", "createdate", "duration", "accessCount", "favoriteLevel");

    private final MovieInfoRepository movieInfoRepository;
    private final MovieStatsRepository movieStatsRepository;
    private final Clock clock;

    public MovieService(
            MovieInfoRepository movieInfoRepository,
            MovieStatsRepository movieStatsRepository,
            Clock clock) {
        this.movieInfoRepository = movieInfoRepository;
        this.movieStatsRepository = movieStatsRepository;
        this.clock = clock;
    }

    @Transactional(readOnly = true)
    public List<MovieResponse> findAll() {
        return movieInfoRepository.findAllDetails();
    }

    @Transactional(readOnly = true)
    public PageResponse<MovieResponse> search(
            MovieSearchCriteria criteria, int page, int size, String sortParam) {
        validateRanges(criteria);
        SortSpec sortSpec = parseSort(sortParam);
        Pageable pageable = PageRequest.of(page, size);
        Page<MovieResponse> result =
                movieInfoRepository.search(
                        criteria, pageable, sortSpec.field(), sortSpec.direction());
        return PageResponse.from(result);
    }

    @Transactional(readOnly = true)
    public MovieResponse findById(Long id) {
        return movieInfoRepository
                .findDetailById(id)
                .orElseThrow(() -> new ResourceNotFoundException("指定された動画が見つかりません。id=" + id));
    }

    @Transactional(readOnly = true)
    public MovieResponse findByUid(String uid) {
        return movieInfoRepository
                .findDetailByUid(uid.trim())
                .orElseThrow(() -> new ResourceNotFoundException("指定された動画が見つかりません。uid=" + uid));
    }

    @Transactional
    public MovieResponse create(MovieCreateRequest request) {
        String normalizedUid = request.uid().trim();
        if (movieInfoRepository.existsByUid(normalizedUid)) {
            throw new ConflictException("同じ uid の動画が既に存在します。uid=" + normalizedUid);
        }
        MovieInfo entity =
                new MovieInfo(
                        normalizedUid,
                        request.title().trim(),
                        normalizeOptionalText(request.path()),
                        request.createdate() != null ? request.createdate() : LocalDate.now(clock),
                        request.uncensoredFlag() != null ? request.uncensoredFlag() : 0,
                        request.mosaicRemovalFlag() != null ? request.mosaicRemovalFlag() : 0,
                        request.duration() != null ? request.duration() : 0);
        MovieInfo saved = movieInfoRepository.save(entity);
        return MovieResponse.of(saved, null);
    }

    @Transactional
    public MovieResponse update(Long id, MovieUpdateRequest request) {
        MovieInfo movie =
                movieInfoRepository
                        .findById(id)
                        .orElseThrow(
                                () -> new ResourceNotFoundException("指定された動画が見つかりません。id=" + id));
        movie.update(
                request.title().trim(),
                normalizeOptionalText(request.path()),
                request.createdate(),
                request.uncensoredFlag(),
                request.mosaicRemovalFlag(),
                request.duration() != null ? request.duration() : 0);
        MovieInfo saved = movieInfoRepository.save(movie);
        MovieStats stats = movieStatsRepository.findById(saved.getUid()).orElse(null);
        return MovieResponse.of(saved, stats);
    }

    @Transactional
    public void delete(Long id) {
        MovieInfo movie =
                movieInfoRepository
                        .findById(id)
                        .orElseThrow(
                                () -> new ResourceNotFoundException("指定された動画が見つかりません。id=" + id));
        movieStatsRepository.findById(movie.getUid()).ifPresent(movieStatsRepository::delete);
        movieInfoRepository.delete(movie);
    }

    @Transactional
    public MovieResponse upsertStats(String uid, MovieStatsRequest request) {
        String normalizedUid = uid.trim();
        MovieInfo movie =
                movieInfoRepository
                        .findByUid(normalizedUid)
                        .orElseThrow(
                                () ->
                                        new ResourceNotFoundException(
                                                "指定された動画が見つかりません。uid=" + normalizedUid));
        MovieStats stats = movieStatsRepository.findById(normalizedUid).orElse(null);
        String normalizedKeywords = normalizeOptionalText(request.keywords());
        if (stats == null) {
            int initialAccess = request.accessCount() != null ? request.accessCount() : 0;
            stats =
                    new MovieStats(
                            normalizedUid,
                            initialAccess,
                            request.favoriteLevel(),
                            normalizedKeywords);
        } else {
            int updatedAccess =
                    request.accessCount() != null ? request.accessCount() : stats.getAccessCount();
            stats.update(updatedAccess, request.favoriteLevel(), normalizedKeywords);
        }
        MovieStats savedStats = movieStatsRepository.save(stats);
        return MovieResponse.of(movie, savedStats);
    }

    @Transactional
    public MovieResponse incrementAccessCount(String uid) {
        String normalizedUid = uid.trim();
        MovieInfo movie =
                movieInfoRepository
                        .findByUid(normalizedUid)
                        .orElseThrow(
                                () ->
                                        new ResourceNotFoundException(
                                                "指定された動画が見つかりません。uid=" + normalizedUid));
        MovieStats stats = movieStatsRepository.findById(normalizedUid).orElse(null);
        if (stats == null) {
            stats = new MovieStats(normalizedUid, 1, 0, null);
        } else {
            stats.incrementAccessCount();
        }
        MovieStats savedStats = movieStatsRepository.save(stats);
        return MovieResponse.of(movie, savedStats);
    }

    private void validateRanges(MovieSearchCriteria criteria) {
        if (criteria == null) {
            return;
        }
        if (criteria.minDuration() != null
                && criteria.maxDuration() != null
                && criteria.minDuration() > criteria.maxDuration()) {
            throw new InvalidRangeException("minDuration は maxDuration 以下で指定してください。");
        }
        if (criteria.minFavoriteLevel() != null
                && criteria.maxFavoriteLevel() != null
                && criteria.minFavoriteLevel() > criteria.maxFavoriteLevel()) {
            throw new InvalidRangeException("minFavoriteLevel は maxFavoriteLevel 以下で指定してください。");
        }
        if (criteria.createdFrom() != null
                && criteria.createdTo() != null
                && criteria.createdFrom().isAfter(criteria.createdTo())) {
            throw new InvalidRangeException("createdFrom は createdTo 以前の日付を指定してください。");
        }
    }

    private String normalizeOptionalText(String value) {
        if (value == null) {
            return null;
        }
        String trimmed = value.trim();
        return trimmed.isEmpty() ? null : trimmed;
    }

    private SortSpec parseSort(String sortParam) {
        if (sortParam == null || sortParam.isBlank()) {
            return new SortSpec("id", Sort.Direction.DESC);
        }
        String[] parts = sortParam.split(",", -1);
        if (parts.length > 2) {
            throw new InvalidSortException("sort パラメータの形式が不正です: " + sortParam);
        }
        String field = parts[0].trim();
        if (!ALLOWED_SORT_FIELDS.contains(field)) {
            throw new InvalidSortException("許可されていないソート項目です: " + field);
        }
        Sort.Direction direction = Sort.Direction.ASC;
        if (parts.length == 2) {
            String dirToken = parts[1].trim().toLowerCase(Locale.ROOT);
            if ("desc".equals(dirToken)) {
                direction = Sort.Direction.DESC;
            } else if (!"asc".equals(dirToken)) {
                throw new InvalidSortException("ソート方向は asc または desc を指定してください: " + parts[1]);
            }
        }
        return new SortSpec(field, direction);
    }

    private record SortSpec(String field, Sort.Direction direction) {}
}
