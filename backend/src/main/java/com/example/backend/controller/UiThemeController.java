package com.example.backend.controller;

import com.example.backend.dto.UiThemeResponse;
import com.example.backend.service.UiThemeService;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/ui-theme")
public class UiThemeController {

    private final UiThemeService uiThemeService;

    public UiThemeController(UiThemeService uiThemeService) {
        this.uiThemeService = uiThemeService;
    }

    @GetMapping
    public UiThemeResponse getTheme() {
        return uiThemeService.getTheme();
    }
}
