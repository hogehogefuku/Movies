package com.example.backend.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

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
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;
import java.util.Optional;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.util.ReflectionTestUtils;

@ActiveProfiles("test")
@ExtendWith(MockitoExtension.class)
class MovieServiceTest {

    private static final Clock FIXED_CLOCK =
            Clock.fixed(Instant.parse("2026-12-26T06:00:00Z"), ZoneId.of("Asia/Tokyo"));

    @Mock private MovieInfoRepository movieInfoRepository;

    @Mock private MovieStatsRepository movieStatsRepository;

    private MovieService movieService;

    @BeforeEach
    void setUp() {
        movieService = new MovieService(movieInfoRepository, movieStatsRepository, FIXED_CLOCK);
    }

    @Test
    void findAllReturnsAllMovieDetails() {
        MovieResponse row =
                new MovieResponse(
                        1L,
                        "u1",
                        "Title",
                        "/p",
                        LocalDate.of(2026, 12, 26),
                        0,
                        0,
                        100,
                        0,
                        0,
                        null,
                        false);
        when(movieInfoRepository.findAllDetails()).thenReturn(List.of(row));

        List<MovieResponse> result = movieService.findAll();

        assertThat(result).hasSize(1);
        assertThat(result.get(0).uid()).isEqualTo("u1");
    }

    @Test
    void searchWithNullCriteriaAndBlankSortUsesDefaultIdDesc() {
        MovieResponse row =
                new MovieResponse(
                        1L,
                        "u1",
                        "Title",
                        "/p",
                        LocalDate.of(2026, 12, 26),
                        0,
                        0,
                        100,
                        0,
                        0,
                        null,
                        false);
        when(movieInfoRepository.search(
                        eq(null), any(Pageable.class), eq("id"), eq(Sort.Direction.DESC)))
                .thenReturn(new PageImpl<>(List.of(row)));

        PageResponse<MovieResponse> res = movieService.search(null, 0, 20, "  ");

        assertThat(res.content()).hasSize(1);
        assertThat(res.content().get(0).uid()).isEqualTo("u1");
    }

    @Test
    void searchWithNullSortAndValidRangesDelegatesCorrectly() {
        MovieSearchCriteria criteria =
                new MovieSearchCriteria(
                        "demo",
                        0,
                        1,
                        60,
                        3600,
                        1,
                        5,
                        2,
                        LocalDate.of(2026, 1, 1),
                        LocalDate.of(2026, 12, 31),
                        true);
        when(movieInfoRepository.search(
                        eq(criteria), any(Pageable.class), eq("id"), eq(Sort.Direction.DESC)))
                .thenReturn(new PageImpl<>(List.of()));

        PageResponse<MovieResponse> res = movieService.search(criteria, 0, 10, null);

        assertThat(res.content()).isEmpty();
    }

    @Test
    void searchSupportsSingleFieldAndExplicitAscDescSort() {
        when(movieInfoRepository.search(
                        any(), any(Pageable.class), eq("title"), eq(Sort.Direction.ASC)))
                .thenReturn(new PageImpl<>(List.of()));
        when(movieInfoRepository.search(
                        any(), any(Pageable.class), eq("favoriteLevel"), eq(Sort.Direction.DESC)))
                .thenReturn(new PageImpl<>(List.of()));

        movieService.search(null, 0, 10, "title");
        movieService.search(null, 0, 10, "title,asc");
        movieService.search(null, 0, 10, "favoriteLevel,desc");

        verify(movieInfoRepository)
                .search(
                        eq(null),
                        any(Pageable.class),
                        eq("favoriteLevel"),
                        eq(Sort.Direction.DESC));
    }

    @Test
    void searchThrowsInvalidRangeOnContradictoryRanges() {
        MovieSearchCriteria badDuration =
                new MovieSearchCriteria(
                        null, null, null, 200, 100, null, null, null, null, null, null);
        MovieSearchCriteria badFavorite =
                new MovieSearchCriteria(null, null, null, null, null, 8, 3, null, null, null, null);
        MovieSearchCriteria badDates =
                new MovieSearchCriteria(
                        null,
                        null,
                        null,
                        null,
                        null,
                        null,
                        null,
                        null,
                        LocalDate.of(2026, 12, 31),
                        LocalDate.of(2026, 1, 1),
                        null);

        assertThatThrownBy(() -> movieService.search(badDuration, 0, 20, "id,desc"))
                .isInstanceOf(InvalidRangeException.class);
        assertThatThrownBy(() -> movieService.search(badFavorite, 0, 20, "id,desc"))
                .isInstanceOf(InvalidRangeException.class);
        assertThatThrownBy(() -> movieService.search(badDates, 0, 20, "id,desc"))
                .isInstanceOf(InvalidRangeException.class);
    }

    @Test
    void searchThrowsInvalidSortOnBadSortParameters() {
        assertThatThrownBy(() -> movieService.search(null, 0, 20, "id,asc,extra"))
                .isInstanceOf(InvalidSortException.class);
        assertThatThrownBy(() -> movieService.search(null, 0, 20, "secret,asc"))
                .isInstanceOf(InvalidSortException.class);
        assertThatThrownBy(() -> movieService.search(null, 0, 20, "id,up"))
                .isInstanceOf(InvalidSortException.class);
    }

    @Test
    void findByIdAndFindByUidReturnDetailOrThrowNotFound() {
        MovieResponse detail =
                new MovieResponse(
                        10L,
                        "u10",
                        "Movie 10",
                        "/m",
                        LocalDate.of(2026, 12, 26),
                        0,
                        0,
                        120,
                        3,
                        4,
                        "tag",
                        true);
        when(movieInfoRepository.findDetailById(10L)).thenReturn(Optional.of(detail));
        when(movieInfoRepository.findDetailById(99L)).thenReturn(Optional.empty());
        when(movieInfoRepository.findDetailByUid("u10")).thenReturn(Optional.of(detail));
        when(movieInfoRepository.findDetailByUid("missing")).thenReturn(Optional.empty());

        assertThat(movieService.findById(10L).uid()).isEqualTo("u10");
        assertThat(movieService.findByUid(" u10 ").id()).isEqualTo(10L);
        assertThatThrownBy(() -> movieService.findById(99L))
                .isInstanceOf(ResourceNotFoundException.class);
        assertThatThrownBy(() -> movieService.findByUid("missing"))
                .isInstanceOf(ResourceNotFoundException.class);
    }

    @Test
    void createAppliesDefaultsAndNormalizesText() {
        when(movieInfoRepository.existsByUid("uid-1")).thenReturn(false);
        when(movieInfoRepository.save(any(MovieInfo.class)))
                .thenAnswer(
                        inv -> {
                            MovieInfo arg = inv.getArgument(0);
                            ReflectionTestUtils.setField(arg, "id", 1L);
                            return arg;
                        });

        MovieResponse res =
                movieService.create(
                        new MovieCreateRequest(
                                " uid-1 ", " Title 1 ", "   ", null, null, null, null));

        assertThat(res.id()).isEqualTo(1L);
        assertThat(res.uid()).isEqualTo("uid-1");
        assertThat(res.title()).isEqualTo("Title 1");
        assertThat(res.path()).isNull();
        assertThat(res.createdate()).isEqualTo(LocalDate.of(2026, 12, 26));
        assertThat(res.uncensoredFlag()).isZero();
        assertThat(res.mosaicRemovalFlag()).isZero();
        assertThat(res.duration()).isZero();
        assertThat(res.hasStats()).isFalse();
    }

    @Test
    void createUsesExplicitValuesAndThrowsConflictOnDuplicateUid() {
        when(movieInfoRepository.existsByUid("uid-2")).thenReturn(false);
        when(movieInfoRepository.existsByUid("dup")).thenReturn(true);
        when(movieInfoRepository.save(any(MovieInfo.class)))
                .thenAnswer(
                        inv -> {
                            MovieInfo arg = inv.getArgument(0);
                            ReflectionTestUtils.setField(arg, "id", 2L);
                            return arg;
                        });

        MovieResponse res =
                movieService.create(
                        new MovieCreateRequest(
                                "uid-2",
                                "Title 2",
                                " /a.mp4 ",
                                LocalDate.of(2025, 5, 1),
                                1,
                                1,
                                900));

        assertThat(res.path()).isEqualTo("/a.mp4");
        assertThat(res.createdate()).isEqualTo(LocalDate.of(2025, 5, 1));
        assertThat(res.uncensoredFlag()).isEqualTo(1);
        assertThat(res.mosaicRemovalFlag()).isEqualTo(1);
        assertThat(res.duration()).isEqualTo(900);

        assertThatThrownBy(
                        () ->
                                movieService.create(
                                        new MovieCreateRequest(
                                                "dup", "Title", null, null, 0, 0, 0)))
                .isInstanceOf(ConflictException.class);
    }

    @Test
    void updateModifiesMovieAndReturnsCombinedStats() {
        MovieInfo existing = createMovie(5L, "u5", "Old");
        MovieStats stats = new MovieStats("u5", 7, 5, "k1");
        when(movieInfoRepository.findById(5L)).thenReturn(Optional.of(existing));
        when(movieInfoRepository.save(existing)).thenReturn(existing);
        when(movieStatsRepository.findById("u5")).thenReturn(Optional.of(stats));

        MovieResponse updated =
                movieService.update(
                        5L,
                        new MovieUpdateRequest(
                                " New ", null, LocalDate.of(2026, 1, 10), 1, 0, null));

        assertThat(updated.title()).isEqualTo("New");
        assertThat(updated.duration()).isZero();
        assertThat(updated.accessCount()).isEqualTo(7);
        assertThat(updated.favoriteLevel()).isEqualTo(5);
        assertThat(updated.hasStats()).isTrue();
    }

    @Test
    void updateThrowsNotFoundWhenMovieMissing() {
        when(movieInfoRepository.findById(404L)).thenReturn(Optional.empty());

        assertThatThrownBy(
                        () ->
                                movieService.update(
                                        404L, new MovieUpdateRequest("T", null, null, 0, 0, 10)))
                .isInstanceOf(ResourceNotFoundException.class);
    }

    @Test
    void deleteRemovesMovieAndStatsIfPresent() {
        MovieInfo withStats = createMovie(1L, "u1", "M1");
        MovieStats stats = new MovieStats("u1", 1, 1, null);
        when(movieInfoRepository.findById(1L)).thenReturn(Optional.of(withStats));
        when(movieStatsRepository.findById("u1")).thenReturn(Optional.of(stats));

        movieService.delete(1L);

        verify(movieStatsRepository).delete(stats);
        verify(movieInfoRepository).delete(withStats);

        MovieInfo withoutStats = createMovie(2L, "u2", "M2");
        when(movieInfoRepository.findById(2L)).thenReturn(Optional.of(withoutStats));
        when(movieStatsRepository.findById("u2")).thenReturn(Optional.empty());

        movieService.delete(2L);

        verify(movieInfoRepository).delete(withoutStats);
        verify(movieStatsRepository, never()).deleteById("u2");
    }

    @Test
    void deleteThrowsNotFoundWhenMissing() {
        when(movieInfoRepository.findById(404L)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> movieService.delete(404L))
                .isInstanceOf(ResourceNotFoundException.class);
    }

    @Test
    void upsertStatsCreatesAndUpdatesStats() {
        MovieInfo movie = createMovie(1L, "u1", "M1");
        when(movieInfoRepository.findByUid("u1")).thenReturn(Optional.of(movie));
        when(movieStatsRepository.save(any(MovieStats.class)))
                .thenAnswer(inv -> inv.getArgument(0));

        // Insert with null accessCount
        when(movieStatsRepository.findById("u1")).thenReturn(Optional.empty());
        MovieResponse inserted =
                movieService.upsertStats(" u1 ", new MovieStatsRequest(null, 4, "  kw1  "));
        assertThat(inserted.accessCount()).isZero();
        assertThat(inserted.favoriteLevel()).isEqualTo(4);
        assertThat(inserted.keywords()).isEqualTo("kw1");

        // Insert with explicit accessCount
        MovieResponse insertedExplicit =
                movieService.upsertStats("u1", new MovieStatsRequest(3, 5, "   "));
        assertThat(insertedExplicit.accessCount()).isEqualTo(3);
        assertThat(insertedExplicit.keywords()).isNull();

        // Update existing keeping accessCount when null
        MovieStats existingStats = new MovieStats("u1", 9, 2, "old");
        when(movieStatsRepository.findById("u1")).thenReturn(Optional.of(existingStats));
        MovieResponse updatedKeep =
                movieService.upsertStats("u1", new MovieStatsRequest(null, 8, "new"));
        assertThat(updatedKeep.accessCount()).isEqualTo(9);
        assertThat(updatedKeep.favoriteLevel()).isEqualTo(8);

        // Update existing overriding accessCount
        MovieResponse updatedOverride =
                movieService.upsertStats("u1", new MovieStatsRequest(12, 10, null));
        assertThat(updatedOverride.accessCount()).isEqualTo(12);
        assertThat(updatedOverride.favoriteLevel()).isEqualTo(10);
    }

    @Test
    void upsertStatsThrowsNotFoundWhenMovieMissing() {
        when(movieInfoRepository.findByUid("none")).thenReturn(Optional.empty());

        assertThatThrownBy(
                        () -> movieService.upsertStats("none", new MovieStatsRequest(0, 1, null)))
                .isInstanceOf(ResourceNotFoundException.class);
    }

    @Test
    void incrementAccessCountCreatesOrIncrementsStats() {
        MovieInfo movie = createMovie(1L, "u1", "M1");
        when(movieInfoRepository.findByUid("u1")).thenReturn(Optional.of(movie));
        when(movieStatsRepository.save(any(MovieStats.class)))
                .thenAnswer(inv -> inv.getArgument(0));

        when(movieStatsRepository.findById("u1")).thenReturn(Optional.empty());
        MovieResponse first = movieService.incrementAccessCount(" u1 ");
        assertThat(first.accessCount()).isEqualTo(1);
        assertThat(first.favoriteLevel()).isZero();

        MovieStats existing = new MovieStats("u1", 5, 3, "tag");
        when(movieStatsRepository.findById("u1")).thenReturn(Optional.of(existing));
        MovieResponse second = movieService.incrementAccessCount("u1");
        assertThat(second.accessCount()).isEqualTo(6);
        assertThat(second.favoriteLevel()).isEqualTo(3);
    }

    @Test
    void incrementAccessCountThrowsNotFoundWhenMovieMissing() {
        when(movieInfoRepository.findByUid("none")).thenReturn(Optional.empty());

        assertThatThrownBy(() -> movieService.incrementAccessCount("none"))
                .isInstanceOf(ResourceNotFoundException.class);
    }

    private MovieInfo createMovie(Long id, String uid, String title) {
        MovieInfo info = new MovieInfo(uid, title, "/path", LocalDate.of(2026, 12, 26), 0, 0, 100);
        ReflectionTestUtils.setField(info, "id", id);
        return info;
    }
}
