package com.example.backend.controller;

import com.example.backend.dto.MoviePlayHistoryItem;
import com.example.backend.dto.MoviePlayHistoryRecordRequest;
import com.example.backend.service.MoviePlayHistoryService;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Min;
import java.util.List;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@Validated
@RestController
@RequestMapping("/api/v1/play-history")
public class MoviePlayHistoryController {

    private final MoviePlayHistoryService moviePlayHistoryService;

    public MoviePlayHistoryController(MoviePlayHistoryService moviePlayHistoryService) {
        this.moviePlayHistoryService = moviePlayHistoryService;
    }

    @GetMapping
    public List<MoviePlayHistoryItem> listHistory() {
        return moviePlayHistoryService.listHistory();
    }

    @PostMapping
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void recordPlay(@Valid @RequestBody MoviePlayHistoryRecordRequest request) {
        moviePlayHistoryService.recordPlay(request.uids(), request.source());
    }

    @DeleteMapping("/{historyId}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void deleteEntry(@PathVariable @Min(1) Long historyId) {
        moviePlayHistoryService.deleteEntry(historyId);
    }

    @DeleteMapping
    public Map<String, Integer> clearHistory() {
        return Map.of("deletedCount", moviePlayHistoryService.clearHistory());
    }
}
