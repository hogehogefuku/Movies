import java.io.File;
import java.net.URI;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;

public class Vlc {

    private static final String VLC_EXE = "C:\\Program Files\\VideoLAN\\VLC\\vlc.exe";
    private static final String START_TIME_SEPARATOR = " --start-time=";
    private static final String GRID6_PREFIX = "GRID6||";
    private static final String CLOSE_ALL_COMMAND = "CLOSE_ALL";
    private static final String ENTRY_DELIMITER = "\\|\\|";
    private static final int GRID_SLOTS = 6;

    public static void main(String[] args) {
        if (args.length == 0) {
            return;
        }

        try {
            String rawInput = args[0];
            String decodedResult = URLDecoder.decode(rawInput, StandardCharsets.UTF_8.name());
            String payload = decodedResult.replaceFirst("^[a-zA-Z]+:", "");

            if (CLOSE_ALL_COMMAND.equalsIgnoreCase(payload.trim())) {
                killAllVlcProcesses();
                return;
            }

            if (payload.startsWith(GRID6_PREFIX)) {
                launchGrid6(payload.substring(GRID6_PREFIX.length()));
                return;
            }

            launchSingle(payload);
        } catch (Exception ex) {
            ex.printStackTrace();
        }
    }

    private static void launchSingle(String workingString) throws Exception {
        ParsedEntry entry = parseEntry(workingString);
        if (entry == null) {
            return;
        }

        File file = new File(entry.filePath);
        killExistingVlcProcess(file.getName());

        List<String> command = new ArrayList<>();
        command.add(VLC_EXE);
        if (entry.startTime != null && !entry.startTime.isEmpty()) {
            command.add("--start-time=" + entry.startTime);
        }
        command.add(entry.filePath);

        new ProcessBuilder(command).start();
    }

    private static void launchGrid6(String rawEntries) throws Exception {
        String[] parts = rawEntries.split(ENTRY_DELIMITER);
        List<ParsedEntry> entries = new ArrayList<>();
        for (String part : parts) {
            ParsedEntry parsed = parseEntry(part);
            if (parsed != null) {
                entries.add(parsed);
            }
        }
        if (entries.isEmpty()) {
            return;
        }

        // Fill up to 6 slots (e.g., if only 1 path was passed, repeat it 6 times)
        List<ParsedEntry> slots = new ArrayList<>(GRID_SLOTS);
        for (int i = 0; i < GRID_SLOTS; i++) {
            slots.add(entries.get(i % entries.size()));
        }

        List<String> pids = new ArrayList<>(GRID_SLOTS);
        for (int i = 0; i < slots.size(); i++) {
            ParsedEntry entry = slots.get(i);
            List<String> command = new ArrayList<>();
            command.add(VLC_EXE);
            command.add("--no-one-instance");
            command.add("--no-video-title-show");
            command.add("--no-qt-video-autoresize");
            command.add("--qt-minimal-view");
            if (i > 0) {
                // Keep audio on top-left slot (0) only so 6 streams don't overlap loudly
                command.add("--no-audio");
            }
            if (entry.startTime != null && !entry.startTime.isEmpty()) {
                command.add("--start-time=" + entry.startTime);
            }
            command.add(entry.filePath);

            Process process = new ProcessBuilder(command).start();
            pids.add(String.valueOf(process.pid()));
            Thread.sleep(150);
        }

        Path scriptPath = resolveTileScriptPath();
        if (Files.isRegularFile(scriptPath)) {
            List<String> psCommand = new ArrayList<>();
            psCommand.add("powershell.exe");
            psCommand.add("-NoProfile");
            psCommand.add("-ExecutionPolicy");
            psCommand.add("Bypass");
            psCommand.add("-WindowStyle");
            psCommand.add("Hidden");
            psCommand.add("-File");
            psCommand.add(scriptPath.toString());
            psCommand.add("-Pids");
            psCommand.add(String.join(",", pids));
            psCommand.add("-Cols");
            psCommand.add("3");
            psCommand.add("-Rows");
            psCommand.add("2");

            new ProcessBuilder(psCommand).start();
        }
    }

    private static ParsedEntry parseEntry(String raw) {
        if (raw == null) {
            return null;
        }
        String trimmed = raw.trim();
        if (trimmed.isEmpty()) {
            return null;
        }
        String filePath = trimmed;
        String startTime = null;
        int splitIndex = trimmed.lastIndexOf(START_TIME_SEPARATOR);
        if (splitIndex != -1) {
            filePath = trimmed.substring(0, splitIndex).trim();
            startTime = trimmed.substring(splitIndex + START_TIME_SEPARATOR.length()).trim();
        }
        if (filePath.isEmpty()) {
            return null;
        }
        filePath = filePath.replace("/", "\\");
        return new ParsedEntry(filePath, startTime);
    }

    private static Path resolveTileScriptPath() {
        try {
            URI location = Vlc.class.getProtectionDomain().getCodeSource().getLocation().toURI();
            Path baseDir = Path.of(location);
            if (!Files.isDirectory(baseDir)) {
                baseDir = baseDir.getParent();
            }
            if (baseDir != null) {
                Path candidate = baseDir.resolve("tile-vlc.ps1");
                if (Files.isRegularFile(candidate)) {
                    return candidate;
                }
            }
        } catch (Exception ignored) {
            // Fall back to default C:\kidou path
        }
        return Path.of("C:\\kidou\\tile-vlc.ps1");
    }

    private static void killExistingVlcProcess(String fileName) {
        try {
            List<String> killCommand = new ArrayList<>();
            killCommand.add("taskkill");
            killCommand.add("/F");
            killCommand.add("/FI");
            killCommand.add("IMAGENAME eq vlc.exe");
            killCommand.add("/FI");
            killCommand.add("WINDOWTITLE eq " + fileName + "*");

            new ProcessBuilder(killCommand).start().waitFor();
            Thread.sleep(100);
        } catch (Exception ignored) {
            // Ignore when no matching process is running
        }
    }

    private static void killAllVlcProcesses() {
        try {
            new ProcessBuilder("taskkill", "/F", "/IM", "vlc.exe").start().waitFor();
        } catch (Exception ignored) {
            // Ignore when no VLC process is running
        }
    }

    private static final class ParsedEntry {
        final String filePath;
        final String startTime;

        ParsedEntry(String filePath, String startTime) {
            this.filePath = filePath;
            this.startTime = startTime;
        }
    }
}
