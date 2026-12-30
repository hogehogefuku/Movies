package com.example.backend.controller;

import com.example.backend.dto.VlcScenarioItem;
import com.example.backend.service.VlcScenarioService;
import java.util.List;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/vlc-scenarios")
public class VlcScenarioController {

    private final VlcScenarioService vlcScenarioService;

    public VlcScenarioController(VlcScenarioService vlcScenarioService) {
        this.vlcScenarioService = vlcScenarioService;
    }

    @GetMapping
    public List<VlcScenarioItem> getScenarios() {
        return vlcScenarioService.getScenarios();
    }
}
