package com.example.backend.controller;

import com.example.backend.dto.SearchPresetItem;
import com.example.backend.service.SearchPresetService;
import java.util.List;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/search-presets")
public class SearchPresetController {

    private final SearchPresetService searchPresetService;

    public SearchPresetController(SearchPresetService searchPresetService) {
        this.searchPresetService = searchPresetService;
    }

    @GetMapping
    public List<SearchPresetItem> getPresets() {
        return searchPresetService.getPresets();
    }
}
