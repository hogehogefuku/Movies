package com.example.backend.repository;

import com.example.backend.dto.MovieResponse;
import com.example.backend.dto.MovieSearchCriteria;
import jakarta.persistence.EntityManager;
import jakarta.persistence.PersistenceContext;
import jakarta.persistence.TypedQuery;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.stereotype.Repository;

@Repository
public class MovieQueryRepositoryImpl implements MovieQueryRepository {

    private static final String SELECT_PROJECTION =
            "SELECT new com.example.backend.dto.MovieResponse("
                    + "m.id, m.uid, m.title, m.path, m.createdate, "
                    + "m.uncensoredFlag, m.mosaicRemovalFlag, m.duration, "
                    + "COALESCE(s.accessCount, 0), COALESCE(s.favoriteLevel, 0), "
                    + "s.keywords, CASE WHEN s.uid IS NOT NULL THEN true ELSE false END) ";

    private static final String FROM_CLAUSE =
            "FROM MovieInfo m LEFT JOIN MovieStats s ON s.uid = m.uid ";

    private static final Map<String, String> SORT_EXPRESSIONS =
            Map.of(
                    "id", "m.id",
                    "uid", "m.uid",
                    "title", "m.title",
                    "createdate", "m.createdate",
                    "duration", "COALESCE(m.duration, 0)",
                    "accessCount", "COALESCE(s.accessCount, 0)",
                    "favoriteLevel", "COALESCE(s.favoriteLevel, 0)");

    @PersistenceContext private EntityManager entityManager;

    @Override
    public List<MovieResponse> findAllDetails() {
        return entityManager
                .createQuery(
                        SELECT_PROJECTION + FROM_CLAUSE + "ORDER BY m.id DESC", MovieResponse.class)
                .getResultList();
    }

    @Override
    public Page<MovieResponse> search(
            MovieSearchCriteria criteria,
            Pageable pageable,
            String sortField,
            Sort.Direction direction) {
        List<String> predicates = new ArrayList<>();
        Map<String, Object> params = new HashMap<>();

        if (criteria != null) {
            appendCriteria(criteria, predicates, params);
        }

        String whereClause =
                predicates.isEmpty() ? "" : "WHERE " + String.join(" AND ", predicates) + " ";

        TypedQuery<Long> countQuery =
                entityManager.createQuery(
                        "SELECT COUNT(m.id) " + FROM_CLAUSE + whereClause, Long.class);
        bindParameters(countQuery, params);
        long total = countQuery.getSingleResult();
        if (total == 0L) {
            return new PageImpl<>(List.of(), pageable, 0L);
        }

        String orderClause = buildOrderClause(sortField, direction);
        TypedQuery<MovieResponse> dataQuery =
                entityManager.createQuery(
                        SELECT_PROJECTION + FROM_CLAUSE + whereClause + orderClause,
                        MovieResponse.class);
        bindParameters(dataQuery, params);
        dataQuery.setFirstResult((int) pageable.getOffset());
        dataQuery.setMaxResults(pageable.getPageSize());

        return new PageImpl<>(dataQuery.getResultList(), pageable, total);
    }

    @Override
    public Optional<MovieResponse> findDetailById(Long id) {
        List<MovieResponse> results =
                entityManager
                        .createQuery(
                                SELECT_PROJECTION + FROM_CLAUSE + "WHERE m.id = :id",
                                MovieResponse.class)
                        .setParameter("id", id)
                        .getResultList();
        return results.stream().findFirst();
    }

    @Override
    public Optional<MovieResponse> findDetailByUid(String uid) {
        List<MovieResponse> results =
                entityManager
                        .createQuery(
                                SELECT_PROJECTION + FROM_CLAUSE + "WHERE m.uid = :uid",
                                MovieResponse.class)
                        .setParameter("uid", uid)
                        .getResultList();
        return results.stream().findFirst();
    }

    private void appendCriteria(
            MovieSearchCriteria criteria, List<String> predicates, Map<String, Object> params) {
        if (criteria.keyword() != null && !criteria.keyword().isBlank()) {
            predicates.add(
                    "(LOWER(m.title) LIKE :keyword OR LOWER(COALESCE(s.keywords, '')) LIKE"
                            + " :keyword)");
            params.put("keyword", "%" + criteria.keyword().trim().toLowerCase(Locale.ROOT) + "%");
        }
        if (criteria.uncensoredFlag() != null) {
            predicates.add("m.uncensoredFlag = :uncensoredFlag");
            params.put("uncensoredFlag", criteria.uncensoredFlag());
        }
        if (criteria.mosaicRemovalFlag() != null) {
            predicates.add("m.mosaicRemovalFlag = :mosaicRemovalFlag");
            params.put("mosaicRemovalFlag", criteria.mosaicRemovalFlag());
        }
        if (criteria.minDuration() != null) {
            predicates.add("COALESCE(m.duration, 0) >= :minDuration");
            params.put("minDuration", criteria.minDuration());
        }
        if (criteria.maxDuration() != null) {
            predicates.add("COALESCE(m.duration, 0) <= :maxDuration");
            params.put("maxDuration", criteria.maxDuration());
        }
        if (criteria.minFavoriteLevel() != null) {
            predicates.add("COALESCE(s.favoriteLevel, 0) >= :minFavoriteLevel");
            params.put("minFavoriteLevel", criteria.minFavoriteLevel());
        }
        if (criteria.maxFavoriteLevel() != null) {
            predicates.add("COALESCE(s.favoriteLevel, 0) <= :maxFavoriteLevel");
            params.put("maxFavoriteLevel", criteria.maxFavoriteLevel());
        }
        if (criteria.minAccessCount() != null) {
            predicates.add("COALESCE(s.accessCount, 0) >= :minAccessCount");
            params.put("minAccessCount", criteria.minAccessCount());
        }
        if (criteria.createdFrom() != null) {
            predicates.add("m.createdate >= :createdFrom");
            params.put("createdFrom", criteria.createdFrom());
        }
        if (criteria.createdTo() != null) {
            predicates.add("m.createdate <= :createdTo");
            params.put("createdTo", criteria.createdTo());
        }
        if (criteria.hasStats() != null) {
            predicates.add(criteria.hasStats() ? "s.uid IS NOT NULL" : "s.uid IS NULL");
        }
    }

    private String buildOrderClause(String sortField, Sort.Direction direction) {
        String expression = SORT_EXPRESSIONS.getOrDefault(sortField, "m.id");
        String dir = direction == Sort.Direction.ASC ? "ASC" : "DESC";
        if ("m.id".equals(expression)) {
            return "ORDER BY m.id " + dir;
        }
        return "ORDER BY " + expression + " " + dir + ", m.id DESC";
    }

    private void bindParameters(TypedQuery<?> query, Map<String, Object> params) {
        for (Map.Entry<String, Object> entry : params.entrySet()) {
            query.setParameter(entry.getKey(), entry.getValue());
        }
    }
}
