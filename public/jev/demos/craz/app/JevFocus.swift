// Jev Focus: a menu-bar number for "am I procrastinating?".
//
// Every 5 seconds during work hours (8 AM to 6 PM) the app reads the front app,
// its window title and, for a browser, the tab's URL, and asks Jev the
// questions in questions.json about it, next to what you said you're working
// on. Jev makes the judgments; the truth table in `verdict` decides the color.
// Outside work hours, and when you've been away for 5 minutes, it asks nothing.
//
// Nothing leaves the machine except the front window's app name, title and URL,
// plus your goal, sent to TypeSafe's API. A call is about 765 tokens, so every
// 5 seconds for 10 hours is about $0.23 a day. Build and run with ./build.sh.

import Cocoa
import ApplicationServices

// MARK: - Settings

let POLL_SECONDS = 5.0     // how often to read the front window and ask Jev
// Work hours: ask only from 8:00 to 17:59, local time. Change them with
//   defaults write com.rhyslindmark.jevfocus workStart -int 9   (and workEnd)
var WORK_START: Int { UserDefaults.standard.object(forKey: "workStart") as? Int ?? 8 }
var WORK_END: Int { UserDefaults.standard.object(forKey: "workEnd") as? Int ?? 18 }
let IDLE_SECONDS = 300.0   // no keyboard or mouse for this long counts as away
// The menu bar's color, by the odds the window isn't for your goal.
let GREEN_BELOW = 0.33, RED_FROM = 0.66
let SCREENSHOT_MAX_PIXELS = 1280   // longest side of the screenshot sent to Jev
let SOURCE_DIR = URL(fileURLWithPath: #filePath).deletingLastPathComponent()

// MARK: - Questions (from questions.json, the same file probe.mjs tests)

struct Questions {
    let model: String
    let endpoint: URL
    let body: [String: Any]          // the `questions` object sent to the API
    let distractionIDs: [String]
    let labels: [String: String]

    static func load() throws -> Questions {
        let url = Bundle.main.url(forResource: "questions", withExtension: "json")
            ?? SOURCE_DIR.appendingPathComponent("questions.json")
        let j = try JSONSerialization.jsonObject(with: Data(contentsOf: url)) as! [String: Any]
        let on = j["on_task"] as! [String: String]
        var body: [String: Any] = ["on_task": ["type": "noul", "instructions": on["instructions"]!,
                                               "criteria": ["true": on["true"]!, "false": on["false"]!]]]
        let ds = j["distractions"] as! [String: [String]]
        for (id, q) in ds {
            body[id] = ["type": "noul", "instructions": q[0], "criteria": ["true": q[1], "false": q[2]]]
        }
        let labels = ["social_feed": "A social feed", "video": "Video for fun", "game": "A game",
                      "news": "News", "shopping": "Shopping"]
        return Questions(model: j["model"] as! String, endpoint: URL(string: j["endpoint"] as! String)!,
                         body: body, distractionIDs: ds.keys.sorted(), labels: labels)
    }
}

// MARK: - The front window

struct Screen: Hashable {
    let app: String
    let title: String
    let url: String
    var windowID: CGWindowID? = nil
    var jpeg: Data? = nil          // a screenshot of the window, when allowed

    // `ref` names the screenshot in the request's assets.
    func state(ref: String?) -> [String: String] {
        var s = ["app": app]
        if !title.isEmpty { s["window_title"] = title }
        if !url.isEmpty { s["url"] = url }
        if let ref, jpeg != nil { s["screenshot"] = ref }
        return s
    }
    var short: String {
        let t = title.isEmpty ? app : "\(app): \(title)"
        return t.count > 70 ? String(t.prefix(69)) + "…" : t
    }
}

func frontScreen() -> Screen? {
    guard let front = NSWorkspace.shared.frontmostApplication else { return nil }
    let name = front.localizedName ?? "Unknown app"
    if front.bundleIdentifier == Bundle.main.bundleIdentifier { return nil }

    var title = ""
    let ax = AXUIElementCreateApplication(front.processIdentifier)
    var win: AnyObject?
    if AXUIElementCopyAttributeValue(ax, kAXFocusedWindowAttribute as CFString, &win) == .success {
        var t: AnyObject?
        if AXUIElementCopyAttributeValue(win as! AXUIElement, kAXTitleAttribute as CFString, &t) == .success {
            title = (t as? String) ?? ""
        }
    }

    var url = ""
    let scripts: [String: String] = [
        "com.google.Chrome": "tell application \"Google Chrome\" to get URL of active tab of front window",
        "company.thebrowser.Browser": "tell application \"Arc\" to get URL of active tab of front window",
        "com.brave.Browser": "tell application \"Brave Browser\" to get URL of active tab of front window",
        "com.apple.Safari": "tell application \"Safari\" to get URL of front document",
    ]
    if let id = front.bundleIdentifier, let src = scripts[id] {
        var err: NSDictionary?
        url = NSAppleScript(source: src)?.executeAndReturnError(&err).stringValue ?? ""
    }
    return Screen(app: name, title: title, url: url, windowID: frontWindowID(pid: front.processIdentifier))
}

// The app's frontmost normal window (layer 0), from the on-screen window list.
func frontWindowID(pid: pid_t) -> CGWindowID? {
    let list = CGWindowListCopyWindowInfo([.optionOnScreenOnly, .excludeDesktopElements], kCGNullWindowID) as? [[String: Any]] ?? []
    for w in list where (w[kCGWindowOwnerPID as String] as? pid_t) == pid && (w[kCGWindowLayer as String] as? Int) == 0 {
        return w[kCGWindowNumber as String] as? CGWindowID
    }
    return nil
}

// A JPEG of one window, its longest side at most SCREENSHOT_MAX_PIXELS.
// Needs Screen Recording; returns nil without it.
func screenshot(windowID: CGWindowID) -> Data? {
    guard CGPreflightScreenCaptureAccess() else { return nil }
    let png = FileManager.default.temporaryDirectory.appendingPathComponent("jevfocus-\(UUID().uuidString).png")
    defer { try? FileManager.default.removeItem(at: png) }
    let p = Process()
    p.executableURL = URL(fileURLWithPath: "/usr/sbin/screencapture")
    p.arguments = ["-x", "-o", "-l\(windowID)", "-t", "png", png.path]
    do { try p.run(); p.waitUntilExit() } catch { return nil }
    guard p.terminationStatus == 0, let src = CGImageSourceCreateWithURL(png as CFURL, nil),
          let img = CGImageSourceCreateThumbnailAtIndex(src, 0, [
            kCGImageSourceCreateThumbnailFromImageAlways: true,
            kCGImageSourceThumbnailMaxPixelSize: SCREENSHOT_MAX_PIXELS] as CFDictionary) else { return nil }
    let out = NSMutableData()
    guard let dst = CGImageDestinationCreateWithData(out, "public.jpeg" as CFString, 1, nil) else { return nil }
    CGImageDestinationAddImage(dst, img, [kCGImageDestinationLossyCompressionQuality: 0.6] as CFDictionary)
    return CGImageDestinationFinalize(dst) ? out as Data : nil
}

func idleSeconds() -> Double {
    CGEventSource.secondsSinceLastEventType(.combinedSessionState, eventType: CGEventType(rawValue: ~0)!)
}

// MARK: - Jev

struct Judgment {
    let onTask: Double
    let distractions: [String: Double]
    var tokens = 0
    var sawScreen = false
    var offTask: Double { 1 - onTask }
    var worstDistraction: (String, Double) { distractions.max { $0.value < $1.value } ?? ("", 0) }
}

// The key lives outside ~/Documents, which macOS guards with a prompt that
// would freeze a menu-bar app. Set it from the menu ("Set API key…").
let KEY_FILE = FileManager.default.homeDirectoryForCurrentUser.appendingPathComponent(".config/jev-focus/.env")

func apiKey() -> String? {
    if let k = ProcessInfo.processInfo.environment["TYPESAFE_API_KEY"], !k.isEmpty { return k }
    guard let text = try? String(contentsOf: KEY_FILE, encoding: .utf8) else { return nil }
    for line in text.split(separator: "\n") where line.hasPrefix("TYPESAFE_API_KEY=") {
        let k = String(line.dropFirst("TYPESAFE_API_KEY=".count)).trimmingCharacters(in: CharacterSet(charactersIn: "\"' "))
        if !k.isEmpty { return k }
    }
    return nil
}

func saveKey(_ k: String) throws {
    try FileManager.default.createDirectory(at: KEY_FILE.deletingLastPathComponent(), withIntermediateDirectories: true)
    try "TYPESAFE_API_KEY=\(k)\n".write(to: KEY_FILE, atomically: true, encoding: .utf8)
    try FileManager.default.setAttributes([.posixPermissions: 0o600], ofItemAtPath: KEY_FILE.path)
}

func ask(_ q: Questions, key: String, goal: String, screen: Screen) async throws -> Judgment {
    var req = URLRequest(url: q.endpoint)
    req.httpMethod = "POST"
    req.setValue("Bearer \(key)", forHTTPHeaderField: "Authorization")
    req.setValue("application/json", forHTTPHeaderField: "Content-Type")
    var body: [String: Any] = ["model": q.model, "questions": q.body]
    if let jpeg = screen.jpeg {
        // Images are a beta ("dreamer-ready") feature, turned on per request.
        let ref = "screenshot-\(UUID().uuidString)"
        req.setValue("true", forHTTPHeaderField: "TypeSafe-Danger-Zone-Images")
        body["assets"] = [ref: ["type": "image", "format": "jpg", "data_base64": jpeg.base64EncodedString()]]
        body["state"] = ["goal": goal, "screen": screen.state(ref: ref)]
    } else {
        body["state"] = ["goal": goal, "screen": screen.state(ref: nil)]
    }
    req.httpBody = try JSONSerialization.data(withJSONObject: body)
    req.timeoutInterval = 20
    let (data, resp) = try await URLSession.shared.data(for: req)
    let code = (resp as? HTTPURLResponse)?.statusCode ?? 0
    guard code == 200 else {
        throw NSError(domain: "Jev", code: code, userInfo: [NSLocalizedDescriptionKey:
            "HTTP \(code): \(String(data: data, encoding: .utf8)?.prefix(120) ?? "")"])
    }
    let answers = (try JSONSerialization.jsonObject(with: data) as? [String: Any])?["answers"] as? [String: Any] ?? [:]
    // A missing answer is an error, never a "no".
    func noul(_ id: String) throws -> Double {
        guard let p = (answers[id] as? [String: Any])?["noul"] as? Double else {
            throw NSError(domain: "Jev", code: 0, userInfo: [NSLocalizedDescriptionKey: "No answer for \(id)"])
        }
        return p
    }
    var ds: [String: Double] = [:]
    for id in q.distractionIDs { ds[id] = try noul(id) }
    let tokens = ((try JSONSerialization.jsonObject(with: data) as? [String: Any])?["usage"] as? [String: Any])?["input_tokens"] as? Int ?? 0
    return Judgment(onTask: try noul("on_task"), distractions: ds, tokens: tokens, sawScreen: screen.jpeg != nil)
}

// MARK: - The truth table

enum Verdict: String {
    case working, unclear, procrastinating, away

    var dot: String {
        switch self {
        case .working: "🟢"; case .unclear: "⚪️"; case .procrastinating: "🔴"; case .away: "💤"
        }
    }
    var words: String {
        switch self {
        case .working: "Working"; case .unclear: "Can't tell"
        case .procrastinating: "Procrastinating"; case .away: "Away"
        }
    }
}

// The number in the menu bar is the odds the window isn't for your goal:
//   under 33%  → 🟢 working (even on X, if it's for the goal)
//   33% to 66% → ⚪️ can't tell
//   66% and up → 🔴 procrastinating
// The distraction questions say why, in the menu; they don't change the color.
func verdict(_ j: Judgment) -> Verdict {
    if j.offTask < GREEN_BELOW { return .working }
    if j.offTask >= RED_FROM { return .procrastinating }
    return .unclear
}

// MARK: - The app

struct Sample { let at: Date; let verdict: Verdict }

final class App: NSObject, NSApplicationDelegate, NSMenuDelegate {
    let item = NSStatusBar.system.statusItem(withLength: NSStatusItem.variableLength)
    var questions: Questions!
    var key: String?
    var goal: String { get { UserDefaults.standard.string(forKey: "goal") ?? "" }
                       set { UserDefaults.standard.set(newValue, forKey: "goal") } }
    var paused = false
    var inFlight = false
    var readScreen: Bool {
        get { UserDefaults.standard.object(forKey: "readScreen") as? Bool ?? true }
        set { UserDefaults.standard.set(newValue, forKey: "readScreen") }
    }
    var offHours = false
    var current: (Screen, Judgment, Verdict)?
    var error: String?
    var samples: [Sample] = []
    var redSince: Date?
    let logURL = FileManager.default.homeDirectoryForCurrentUser
        .appendingPathComponent("Library/Application Support/JevFocus/log.jsonl")

    func applicationDidFinishLaunching(_ n: Notification) {
        do { questions = try Questions.load() } catch { fatal("Couldn't read questions.json: \(error)") }
        key = apiKey()
        _ = AXIsProcessTrustedWithOptions([kAXTrustedCheckOptionPrompt.takeUnretainedValue(): true] as CFDictionary)
        if readScreen && !CGPreflightScreenCaptureAccess() { _ = CGRequestScreenCaptureAccess() }
        try? FileManager.default.createDirectory(at: logURL.deletingLastPathComponent(), withIntermediateDirectories: true)
        let menu = NSMenu(); menu.delegate = self; item.menu = menu
        render()
        DispatchQueue.main.async {
            if self.key == nil { self.askKey() }
            if self.goal.isEmpty { self.askGoal() }
        }
        Timer.scheduledTimer(withTimeInterval: POLL_SECONDS, repeats: true) { _ in self.tick() }
        tick()
    }

    func fatal(_ msg: String) {
        let a = NSAlert(); a.messageText = "Jev Focus"; a.informativeText = msg; a.runModal()
        NSApp.terminate(nil)
    }

    func debug(_ m: @autoclosure () -> String) {
        if ProcessInfo.processInfo.environment["JEVFOCUS_DEBUG"] != nil { print(m()); fflush(stdout) }
    }

    func tick() {
        debug("tick paused=\(paused) goal=\(!goal.isEmpty) idle=\(Int(idleSeconds())) front=\(String(describing: frontScreen()))")
        guard !paused, !goal.isEmpty else { return render() }
        let hour = Calendar.current.component(.hour, from: Date())
        offHours = hour < WORK_START || hour >= WORK_END
        if offHours { current = nil; return render() }
        if idleSeconds() > IDLE_SECONDS { return record(.away) }
        guard let s = frontScreen() else { return }
        guard !inFlight else { return }       // one call at a time
        guard let key else { error = "No TypeSafe API key yet: use Set API key…"; return render() }
        inFlight = true
        let goal = self.goal, wantScreen = readScreen, q = questions!
        debug("asking about \(s.short)")
        Task.detached {
            do {
                var shot = s
                if wantScreen, let id = s.windowID { shot.jpeg = screenshot(windowID: id) }
                let j = try await ask(q, key: key, goal: goal, screen: shot)
                await MainActor.run { self.debug("answer on_task=\(j.onTask) screen=\(j.sawScreen) tokens=\(j.tokens) \(j.distractions)"); self.inFlight = false; self.error = nil; self.show(s, j) }
            } catch {
                await MainActor.run { self.inFlight = false; self.error = error.localizedDescription; self.debug("error \(error)"); self.render() }
            }
        }
    }

    func show(_ s: Screen, _ j: Judgment) {
        let v = verdict(j)
        current = (s, j, v)
        record(v)
    }

    func record(_ v: Verdict) {
        let now = Date()
        samples.append(Sample(at: now, verdict: v))
        samples.removeAll { now.timeIntervalSince($0.at) > 3600 }
        if v == .procrastinating { redSince = redSince ?? now } else if v != .away { redSince = nil }
        if v == .away { current = nil }
        var line: [String: Any] = ["at": ISO8601DateFormatter().string(from: now), "verdict": v.rawValue]
        if let (s, j, _) = current, v != .away { line["app"] = s.app; line["title"] = s.title; line["on_task"] = j.onTask; line["screen"] = j.sawScreen; line["tokens"] = j.tokens }
        if !FileManager.default.fileExists(atPath: logURL.path) {
            FileManager.default.createFile(atPath: logURL.path, contents: nil)
        }
        if let d = try? JSONSerialization.data(withJSONObject: line), let h = try? FileHandle(forWritingTo: logURL) {
            h.seekToEndOfFile(); h.write(d + Data("\n".utf8)); try? h.close()
        }
        render()
    }

    // Share of the last hour's present samples that were working.
    var lastHour: String {
        let present = samples.filter { $0.verdict != .away && $0.verdict != .unclear }
        guard present.count >= 6 else { return "Last hour: not enough yet" }
        let on = present.filter { $0.verdict == .working }.count
        return "Last hour: on task \(Int((Double(on) / Double(present.count) * 100).rounded()))% of the time"
    }

    func render() {
        let title: String
        if goal.isEmpty { title = "Jev ?" }
        else if paused { title = "Jev ⏸" }
        else if offHours { title = "Jev 🌙" }
        else if error != nil && current == nil { title = "Jev ⚠︎" }
        else if samples.last?.verdict == .away { title = "💤" }
        else if let (_, j, v) = current { title = "\(v.dot) \(Int(((1 - j.onTask) * 100).rounded()))%" }
        else { title = "Jev …" }
        item.button?.title = title
        item.button?.toolTip = "Odds the front window isn't for what you're working on"
    }

    func menuNeedsUpdate(_ menu: NSMenu) {
        menu.removeAllItems()
        func add(_ t: String, _ sel: Selector? = nil, key k: String = "") {
            let i = NSMenuItem(title: t, action: sel, keyEquivalent: k); i.target = self
            if sel == nil { i.isEnabled = false }
            menu.addItem(i)
        }
        add(goal.isEmpty ? "Not working on anything yet" : "Working on: \(goal.count > 60 ? String(goal.prefix(59)) + "…" : goal)")
        add("Change what I'm working on…", #selector(askGoal), key: "g")
        menu.addItem(.separator())
        if let (s, j, v) = current, samples.last?.verdict != .away {
            add("\(v.dot) \(v.words)")
            if let since = redSince, v == .procrastinating {
                add("   for \(max(1, Int(Date().timeIntervalSince(since) / 60))) min")
            }
            add(s.short)
            add("   \(pct(j.offTask)) odds this isn't for your goal\(j.sawScreen ? ", from the screen" : ", from the title")")
            for (id, p) in j.distractions.sorted(by: { $0.value > $1.value }) where p >= 0.15 {
                add("   \(pct(p)) \(questions.labels[id] ?? id)")
            }
        } else if samples.last?.verdict == .away {
            add("💤 Away: no input for \(Int(IDLE_SECONDS / 60)) min")
        }
        if offHours { add("🌙 Off: asks only \(WORK_START) AM to \(WORK_END - 12) PM") }
        if let e = error { add("⚠︎ \(e)") }
        if key == nil { add("Set API key…", #selector(askKey)) }
        if readScreen && !CGPreflightScreenCaptureAccess() { add("Allow Screen Recording to read the screen…", #selector(openScreenRec)) }
        if !AXIsProcessTrusted() { add("Allow Accessibility to read window titles…", #selector(openAX)) }
        menu.addItem(.separator())
        add(lastHour)
        let rs = NSMenuItem(title: "Read the screen", action: #selector(toggleScreen), keyEquivalent: "")
        rs.target = self; rs.state = readScreen ? .on : .off
        menu.addItem(rs)
        add(paused ? "Resume" : "Pause", #selector(togglePause), key: "p")
        add("Open log", #selector(openLog))
        add("Quit", #selector(NSApplication.terminate(_:)), key: "q")
        menu.items.last?.target = NSApp
    }

    func pct(_ p: Double) -> String { "\(Int((p * 100).rounded()))%".padding(toLength: 4, withPad: " ", startingAt: 0) }

    @objc func askGoal() {
        NSApp.activate(ignoringOtherApps: true)
        let a = NSAlert()
        a.messageText = "What are you working on?"
        a.informativeText = "Jev judges each window against this. Be specific: \"writing the Jev Focus README\" beats \"work\"."
        let f = NSTextField(frame: NSRect(x: 0, y: 0, width: 320, height: 24))
        f.stringValue = goal
        a.accessoryView = f
        a.addButton(withTitle: "Save"); a.addButton(withTitle: "Cancel")
        a.window.initialFirstResponder = f
        if a.runModal() == .alertFirstButtonReturn {
            let g = f.stringValue.trimmingCharacters(in: .whitespacesAndNewlines)
            if !g.isEmpty { goal = g; current = nil; samples.removeAll(); redSince = nil; tick() }
        }
        render()
    }

    @objc func askKey() {
        NSApp.activate(ignoringOtherApps: true)
        let a = NSAlert()
        a.messageText = "Paste your TypeSafe API key"
        a.informativeText = "Saved to ~/.config/jev-focus/.env, readable only by you."
        let f = NSSecureTextField(frame: NSRect(x: 0, y: 0, width: 320, height: 24))
        a.accessoryView = f
        a.addButton(withTitle: "Save"); a.addButton(withTitle: "Cancel")
        a.window.initialFirstResponder = f
        guard a.runModal() == .alertFirstButtonReturn else { return }
        let k = f.stringValue.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !k.isEmpty else { return }
        do { try saveKey(k); key = k; error = nil; tick() }
        catch { self.error = "Couldn't save the key: \(error.localizedDescription)"; render() }
    }

    @objc func togglePause() { paused.toggle(); if paused { current = nil }; render(); tick() }
    @objc func toggleScreen() {
        readScreen.toggle()
        if readScreen && !CGPreflightScreenCaptureAccess() { _ = CGRequestScreenCaptureAccess() }
    }
    @objc func openScreenRec() {
        NSWorkspace.shared.open(URL(string: "x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture")!)
    }
    // macOS has no default app for .jsonl, so name one: TextEdit, on every Mac.
    @objc func openLog() {
        let textEdit = URL(fileURLWithPath: "/System/Applications/TextEdit.app")
        NSWorkspace.shared.open([logURL], withApplicationAt: textEdit, configuration: NSWorkspace.OpenConfiguration())
    }
    @objc func openAX() {
        NSWorkspace.shared.open(URL(string: "x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility")!)
    }
}

let app = NSApplication.shared
let delegate = App()
app.delegate = delegate
app.setActivationPolicy(.accessory)
app.run()
