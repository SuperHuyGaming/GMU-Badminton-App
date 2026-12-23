require('dotenv').config();
const request = require("supertest");
const express = require("express");
const jwt = require("jsonwebtoken");
const mongoose = require("mongoose");
const axios = require("axios");
const dns = require("dns");
const { NON_DATE_FAKEABLES } = require("./helpers/fakeDateOnly");

jest.mock("../utils/redis", () => ({
    keys: jest.fn().mockResolvedValue([]),
    del: jest.fn().mockResolvedValue(1),
    get: jest.fn().mockResolvedValue(null),
    set: jest.fn().mockResolvedValue("OK")
}));

jest.mock("../utils/aiParser", () => ({
    parseDiscoveredWebpage: jest.fn(),
    parseInstagramPost: jest.fn()
}));

const {
    levenshteinDistance,
    stringSimilarity,
    isDuplicateTournament,
    isSafeExternalUrl,
    fastHeuristicPreFilter,
    processDiscoveryQueue,
    huntGoogleForTournaments,
    huntRegionalClubsAndEnqueue,
    runFullAutonomousHunt,
    DISCOVERY_SOURCE_URLS,
    wipeAndRestartTournamentSystem
} = require("../utils/autonomousHunter");

const {
    isDmvRegion,
    parseTournamentSoftwareHtml,
    crawlTournamentSoftware,
    huntTournamentSoftwareAndEnqueue,
    TS_BASE_URL
} = require("../utils/tournamentSoftwareCrawler");

const DiscoveryQueue = require("../models/DiscoveryQueue");
const ProposedTournament = require("../models/ProposedTournament");
const Tournament = require("../models/Tournament");
const adminTournamentsRoutes = require("../routes/adminTournaments");
const { parseDiscoveredWebpage } = require("../utils/aiParser");

const JWT_SECRET = process.env.JWT_SECRET || "gmu_badminton_super_secret_key_2026";
const adminToken = jwt.sign(
    { id: "650000000000000000000099", userId: "650000000000000000000099", role: "admin", name: "Admin" },
    JWT_SECRET
);
const userToken = jwt.sign(
    { id: "650000000000000000000001", userId: "650000000000000000000001", role: "user", name: "Player" },
    JWT_SECRET
);

const app = express();
app.use(express.json());
app.use("/api/admin/tournaments", adminTournamentsRoutes);

describe("Autonomous Tournament Hunter Suite", () => {
    beforeEach(() => {
        jest.clearAllMocks();
    });

    describe("1. Fuzzy Matching & Levenshtein Distance Algorithm", () => {
        test("computes exact distance 0 and similarity 1.0 for identical strings", () => {
            expect(levenshteinDistance("GMU Open", "GMU Open")).toBe(0);
            expect(stringSimilarity("GMU Open", "GMU Open")).toBe(1.0);
        });

        test("computes correct distance for single character edits", () => {
            expect(levenshteinDistance("kitten", "sitting")).toBe(3);
            expect(stringSimilarity("tournament", "tournamnt")).toBeGreaterThan(0.85);
        });

        test("handles empty and null strings safely", () => {
            expect(levenshteinDistance("", "abc")).toBe(3);
            expect(levenshteinDistance(null, "abc")).toBe(3);
            expect(stringSimilarity("", "abc")).toBe(0);
            expect(stringSimilarity(null, null)).toBe(0);
        });

        test("detects exact and normalized duplicate tournament names", () => {
            const existing = [{ tournamentName: "GMU Spring Open 2027" }];
            expect(isDuplicateTournament("gmu spring open 2027", existing)).toBe(true);
            expect(isDuplicateTournament("GMU Spring Open 2027!!", existing)).toBe(true);
        });

        test("detects fuzzy typos and variations above threshold", () => {
            const existing = [{ tournamentName: "Capital Badminton Open 2027" }];
            // Minor typo
            expect(isDuplicateTournament("Capital Badminton Opn 2027", existing, 0.75)).toBe(true);
            // Completely different event
            expect(isDuplicateTournament("Seattle West Coast Open", existing, 0.75)).toBe(false);
        });

        test("detects substring containment for long tournament titles", () => {
            const existing = [{ tournamentName: "Northern Virginia Badminton Championship" }];
            expect(isDuplicateTournament("Northern Virginia Badminton Championship 2027", existing)).toBe(true);
        });
    });

    describe("2. SSRF Protection & URL Validation", () => {
        test("allows legitimate public HTTPS tournament URLs", () => {
            expect(isSafeExternalUrl("https://usabadminton.tournamentsoftware.com/event/123")).toBe(true);
            expect(isSafeExternalUrl("https://capitalbadminton.com/tournaments")).toBe(true);
        });

        test("blocks localhost, loopback, and private IPv4 ranges", () => {
            expect(isSafeExternalUrl("http://localhost:5000/admin")).toBe(false);
            expect(isSafeExternalUrl("http://127.0.0.1:8080")).toBe(false);
            expect(isSafeExternalUrl("http://169.254.169.254/latest/meta-data")).toBe(false);
            expect(isSafeExternalUrl("http://10.0.0.1/secrets")).toBe(false);
            expect(isSafeExternalUrl("http://192.168.1.1/router")).toBe(false);
            expect(isSafeExternalUrl("http://172.16.0.1/private")).toBe(false);
        });

        test("blocks invalid protocols and malformed strings", () => {
            expect(isSafeExternalUrl("file:///etc/passwd")).toBe(false);
            expect(isSafeExternalUrl("ftp://tournament.com")).toBe(false);
            expect(isSafeExternalUrl("not a url")).toBe(false);
            expect(isSafeExternalUrl(null)).toBe(false);
        });
    });

    describe("2.5 Fast Zero-Quota Heuristic Pre-Filter", () => {
        test("immediately rejects other sports without touching Gemini", () => {
            expect(fastHeuristicPreFilter("https://fiba.tournamentsoftware.com/", "")).toContain("Non-badminton");
            expect(fastHeuristicPreFilter("https://example.com/event", "17th Annual ITPA Golf Tournament")).toContain("Non-badminton");
            expect(fastHeuristicPreFilter("https://example.com/game", "Police vs Firefighters Basketball")).toContain("Non-badminton");
        });

        test("immediately rejects foreign/international federations and overseas domains", () => {
            expect(fastHeuristicPreFilter("https://badmintoneurope.com/web/calendar", "")).toContain("International");
            expect(fastHeuristicPreFilter("https://corporate.bwfbadminton.com/events", "")).toContain("International");
            expect(fastHeuristicPreFilter("https://www.badmintonitalia.it/it/", "")).toContain("International");
            expect(fastHeuristicPreFilter("https://badminton.de/turniere", "")).toContain("Foreign domain");
        });

        test("immediately rejects explicit past tournament years in URL", () => {
            expect(fastHeuristicPreFilter("https://example.com/tournaments/2024-open", "")).toContain("Explicit past");
            expect(fastHeuristicPreFilter("https://example.com/spring-2025-championship", "")).toContain("Explicit past");
        });

        test("allows legitimate DMV collegiate & regional badminton candidate URLs", () => {
            expect(fastHeuristicPreFilter("https://example.com/tournament-1", "GMU Terrapin Classic DMV 2027")).toBeNull();
            expect(fastHeuristicPreFilter("https://usabadminton.tournamentsoftware.com/tournament/123", "2026 Mid-Atlantic Open")).toBeNull();
            expect(fastHeuristicPreFilter("https://capitalbadminton.com/events", "Maryland Spring Badminton 2026")).toBeNull();
        });
    });

    describe("3. TournamentSoftware.com Crawler & Parser", () => {
        test("identifies DMV geographic locations correctly", () => {
            expect(isDmvRegion("Fairfax, VA")).toBe(true);
            expect(isDmvRegion("College Park, Maryland")).toBe(true);
            expect(isDmvRegion("Washington DC")).toBe(true);
            expect(isDmvRegion("Philadelphia, PA")).toBe(true);
            expect(isDmvRegion("Raleigh, NC")).toBe(true);
            expect(isDmvRegion("ZIP: 22030")).toBe(true);
            expect(isDmvRegion("Los Angeles, CA")).toBe(false);
            expect(isDmvRegion("Dallas, TX")).toBe(false);
        });

        test("parses tournament HTML cards and extracts structured events", () => {
            const sampleHtml = `
                <div class="tournament-list">
                    <div class="media">
                        <div class="media-body">
                            <h4 class="media-heading">
                                <a href="/tournament/12345">2027 Capital Open Badminton Championships</a>
                            </h4>
                            <span class="location">Columbia, MD 21045</span>
                            <span class="dates">Oct 24 - 25, 2027</span>
                        </div>
                    </div>
                    <div class="media">
                        <div class="media-body">
                            <h4 class="media-heading">
                                <a href="/tournament/99999">San Diego Winter Classic</a>
                            </h4>
                            <span class="location">San Diego, CA</span>
                            <span class="dates">Dec 01, 2027</span>
                        </div>
                    </div>
                </div>
            `;

            const results = parseTournamentSoftwareHtml(sampleHtml, TS_BASE_URL);
            expect(results).toHaveLength(2);

            const dmvEvent = results.find(r => r.tournamentName.includes("Capital Open"));
            expect(dmvEvent).toBeDefined();
            expect(dmvEvent.isDmv).toBe(true);
            expect(dmvEvent.sourceUrl).toContain("12345");
            expect(dmvEvent.location).toContain("MD");

            const caEvent = results.find(r => r.tournamentName.includes("San Diego"));
            expect(caEvent).toBeDefined();
            expect(caEvent.isDmv).toBe(false);
        });

        test("handles empty or malformed HTML without throwing", () => {
            expect(parseTournamentSoftwareHtml("")).toEqual([]);
            expect(parseTournamentSoftwareHtml(null)).toEqual([]);
            expect(parseTournamentSoftwareHtml("<div>No tournaments here</div>")).toEqual([]);
        });
    });

    describe("4. Discovery Queue Processing & AI Evaluation", () => {
        let memSpy = null;
        let axiosGetSpy = null;
        let axiosHeadSpy = null;
        let dnsSpy = null;

        beforeEach(() => {
            // Isolate test runner memory so CI or cumulative multi-suite memory (>200MB) does not trigger heap guards
            memSpy = jest.spyOn(process, 'memoryUsage').mockReturnValue({
                heapUsed: 80 * 1024 * 1024,
                heapTotal: 120 * 1024 * 1024,
                rss: 160 * 1024 * 1024,
                external: 5 * 1024 * 1024
            });
            axiosGetSpy = jest.spyOn(axios, 'get').mockResolvedValue({
                status: 200,
                data: '<html><body>DMV Badminton 2027</body></html>'
            });
            axiosHeadSpy = jest.spyOn(axios, 'head').mockResolvedValue({
                status: 200,
                headers: {},
                data: ''
            });
            dnsSpy = jest.spyOn(dns.promises, 'lookup').mockResolvedValue([
                { address: '93.184.216.34', family: 4 }
            ]);
        });

        afterEach(() => {
            if (dnsSpy) {
                dnsSpy.mockRestore();
                dnsSpy = null;
            }
            if (memSpy) {
                memSpy.mockRestore();
                memSpy = null;
            }
            if (axiosGetSpy) {
                axiosGetSpy.mockRestore();
                axiosGetSpy = null;
            }
            if (axiosHeadSpy) {
                axiosHeadSpy.mockRestore();
                axiosHeadSpy = null;
            }
        });

        test("processes discovery queue items and routes approved to ProposedTournament", async () => {
            const mockFind = jest.spyOn(DiscoveryQueue, "find").mockReturnValue({
                limit: jest.fn().mockResolvedValue([
                    {
                        sourceUrl: "https://example.com/tournament-1",
                        rawSnippet: "GMU Terrapin Classic DMV 2027",
                        sourceType: "GOOGLE_SEARCH",
                        status: "PENDING_AI_REVIEW",
                        save: jest.fn().mockResolvedValue(true)
                    }
                ])
            });

            jest.spyOn(Tournament, "find").mockReturnValue({
                lean: jest.fn().mockResolvedValue([])
            });
            jest.spyOn(ProposedTournament, "find").mockReturnValue({
                lean: jest.fn().mockResolvedValue([])
            });
            const mockCreateProposal = jest.spyOn(ProposedTournament, "create").mockResolvedValue({
                _id: "650000000000000000000088",
                tournamentName: "GMU Terrapin Classic DMV 2027",
                status: "pending"
            });

            parseDiscoveredWebpage.mockResolvedValue({
                isValidDmvTournament: true,
                tournamentName: "GMU Terrapin Classic DMV 2027",
                hostLocation: "Fairfax, VA",
                startDate: "2027-11-15",
                confidenceScore: 94
            });

            const summary = await processDiscoveryQueue(5);
            expect(summary.approved).toBe(1);
            expect(summary.rejected).toBe(0);
            expect(mockCreateProposal).toHaveBeenCalledWith(
                expect.objectContaining({
                    tournamentName: "GMU Terrapin Classic DMV 2027",
                    status: "pending",
                    confidenceScore: 94
                })
            );

            mockFind.mockRestore();
            mockCreateProposal.mockRestore();
        });

        test("rejects items failing AI DMV gatekeeper", async () => {
            const mockItem = {
                sourceUrl: "https://example.com/california-open",
                rawSnippet: "California State Open",
                sourceType: "GOOGLE_SEARCH",
                status: "PENDING_AI_REVIEW",
                save: jest.fn().mockResolvedValue(true)
            };

            jest.spyOn(DiscoveryQueue, "find").mockReturnValue({
                limit: jest.fn().mockResolvedValue([mockItem])
            });
            jest.spyOn(Tournament, "find").mockReturnValue({ lean: jest.fn().mockResolvedValue([]) });
            jest.spyOn(ProposedTournament, "find").mockReturnValue({ lean: jest.fn().mockResolvedValue([]) });

            parseDiscoveredWebpage.mockResolvedValue({
                isValidDmvTournament: false
            });

            const summary = await processDiscoveryQueue(5);
            expect(summary.rejected).toBe(1);
            expect(mockItem.status).toBe("REJECTED_BY_AI");
            expect(mockItem.save).toHaveBeenCalled();
        });
    });

    describe("5. Admin Discovery Queue REST Endpoints", () => {
        test("GET /api/admin/tournaments/discovery-queue requires admin auth", async () => {
            const resNoAuth = await request(app).get("/api/admin/tournaments/discovery-queue");
            expect(resNoAuth.status).toBe(401);

            const resUser = await request(app)
                .get("/api/admin/tournaments/discovery-queue")
                .set("Authorization", `Bearer ${userToken}`);
            expect(resUser.status).toBe(403);
        });

        test("GET /api/admin/tournaments/discovery-queue returns queued items for admin", async () => {
            jest.spyOn(DiscoveryQueue, "find").mockReturnValue({
                sort: jest.fn().mockReturnValue({
                    limit: jest.fn().mockResolvedValue([
                        {
                            _id: "650000000000000000000001",
                            sourceUrl: "https://usabadminton.tournamentsoftware.com/event/1",
                            status: "PENDING_AI_REVIEW"
                        }
                    ])
                })
            });
            jest.spyOn(DiscoveryQueue, "countDocuments").mockResolvedValue(1);

            const res = await request(app)
                .get("/api/admin/tournaments/discovery-queue")
                .set("Authorization", `Bearer ${adminToken}`);

            expect(res.status).toBe(200);
            expect(res.body.items).toHaveLength(1);
            expect(res.body.totalCount).toBe(1);
        });

        test("POST /api/admin/tournaments/discovery-queue/process triggers queue execution", async () => {
            jest.spyOn(DiscoveryQueue, "find").mockReturnValue({
                limit: jest.fn().mockResolvedValue([])
            });

            const res = await request(app)
                .post("/api/admin/tournaments/discovery-queue/process")
                .set("Authorization", `Bearer ${adminToken}`)
                .send({ batchSize: 5 });

            expect(res.status).toBe(200);
            expect(res.body.message).toContain("Discovery queue processing complete");
        });
    });

    describe("6. Clean Slate and Non-Seeded Hunter Engine", () => {
        test("huntGoogleForTournaments enqueues items with NO rawSnippet field when seeding from DISCOVERY_SOURCE_URLS", async () => {
            jest.spyOn(DiscoveryQueue, "findOne").mockResolvedValue(null);
            const mockCreate = jest.spyOn(DiscoveryQueue, "create").mockResolvedValue({});

            const origApify = process.env.APIFY_API_TOKEN;
            delete process.env.APIFY_API_TOKEN;

            try {
                const count = await huntGoogleForTournaments();
                expect(count.newDiscoveries).toBe(DISCOVERY_SOURCE_URLS.length);
                expect(mockCreate).toHaveBeenCalledTimes(DISCOVERY_SOURCE_URLS.length);
                mockCreate.mock.calls.forEach(call => {
                    const payload = call[0];
                    expect(payload).not.toHaveProperty("rawSnippet");
                    expect(DISCOVERY_SOURCE_URLS).toContain(payload.sourceUrl);
                });
            } finally {
                process.env.APIFY_API_TOKEN = origApify;
            }
        });

        test("wipeAndRestartTournamentSystem never calls Tournament.bulkWrite in production or development", async () => {
            const originalReadyState = mongoose.connection.readyState;
            Object.defineProperty(mongoose.connection, "readyState", { value: 1, configurable: true });

            jest.spyOn(DiscoveryQueue, "deleteMany").mockResolvedValue({ deletedCount: 0 });
            jest.spyOn(ProposedTournament, "deleteMany").mockResolvedValue({ deletedCount: 0 });
            jest.spyOn(Tournament, "deleteMany").mockResolvedValue({ deletedCount: 0 });
            const mockBulkWrite = jest.spyOn(Tournament, "bulkWrite").mockResolvedValue({});

            const origEnv = process.env.NODE_ENV;
            try {
                process.env.NODE_ENV = 'production';
                await wipeAndRestartTournamentSystem();
                expect(mockBulkWrite).not.toHaveBeenCalled();

                process.env.NODE_ENV = 'development';
                await wipeAndRestartTournamentSystem();
                expect(mockBulkWrite).not.toHaveBeenCalled();
            } finally {
                process.env.NODE_ENV = origEnv;
                Object.defineProperty(mongoose.connection, "readyState", { value: originalReadyState, configurable: true });
            }
        });

        test("processDiscoveryQueue: rejects item with < 50 chars when fetch fails and has no snippet without calling parseDiscoveredWebpage", async () => {
            const memSpy = jest.spyOn(process, "memoryUsage").mockReturnValue({
                heapUsed: 50 * 1024 * 1024,
                heapTotal: 100 * 1024 * 1024,
                rss: 150 * 1024 * 1024,
                external: 5 * 1024 * 1024
            });

            const dnsSpy = jest.spyOn(dns.promises, "lookup").mockResolvedValue([
                { address: "93.184.216.34", family: 4 }
            ]);

            const axios = require("axios");
            jest.spyOn(axios, "get").mockRejectedValue(new Error("Network Error"));

            parseDiscoveredWebpage.mockClear();

            const mockItem = {
                sourceUrl: "https://example.com/dead-link",
                rawSnippet: null,
                sourceType: "GOOGLE_SEARCH",
                status: "PENDING_AI_REVIEW",
                save: jest.fn().mockResolvedValue(true)
            };

            jest.spyOn(DiscoveryQueue, "find").mockReturnValue({
                limit: jest.fn().mockResolvedValue([mockItem])
            });
            jest.spyOn(Tournament, "find").mockReturnValue({ lean: jest.fn().mockResolvedValue([]) });
            jest.spyOn(ProposedTournament, "find").mockReturnValue({ lean: jest.fn().mockResolvedValue([]) });

            try {
                const summary = await processDiscoveryQueue(5);
                expect(summary.rejected).toBe(1);
                expect(mockItem.status).toBe("REJECTED_BY_AI");
                expect(mockItem.errorMessage).toBe("no usable page content");
                expect(parseDiscoveredWebpage).not.toHaveBeenCalled();
            } finally {
                memSpy.mockRestore();
                dnsSpy.mockRestore();
            }
        });
    });

    describe("7. Queue Wipe & Date Sanitization", () => {
        const { sanitizeParsedDate } = jest.requireActual("../utils/aiParser");

        test("sanitizeParsedDate enforces 2026+ active year when given legacy 2001 or past dates", () => {
            const sanitized2001 = sanitizeParsedDate("2001-04-12");
            expect(new Date(sanitized2001).getFullYear()).toBeGreaterThanOrEqual(2026);

            const sanitizedEmpty = sanitizeParsedDate(null, 4);
            expect(new Date(sanitizedEmpty).getFullYear()).toBeGreaterThanOrEqual(2026);

            const valid2026 = sanitizeParsedDate("2026-11-15");
            expect(valid2026).toBe("2026-11-15");
        });

        test("wipeAndRestartTournamentSystem returns error if mongoose is disconnected", async () => {
            const originalReadyState = mongoose.connection.readyState;
            Object.defineProperty(mongoose.connection, "readyState", { value: 0, configurable: true });

            const res = await wipeAndRestartTournamentSystem();
            expect(res.success).toBe(false);
            expect(res.message).toBe("Database not connected");

            Object.defineProperty(mongoose.connection, "readyState", { value: originalReadyState, configurable: true });
        });

        test("wipeAndRestartTournamentSystem purges queues and pre-2026 tournaments", async () => {
            const originalReadyState = mongoose.connection.readyState;
            Object.defineProperty(mongoose.connection, "readyState", { value: 1, configurable: true });

            const mockDelQueue = jest.spyOn(DiscoveryQueue, "deleteMany").mockResolvedValue({ deletedCount: 15 });
            const mockDelProposed = jest.spyOn(ProposedTournament, "deleteMany").mockResolvedValue({ deletedCount: 3 });
            const mockDelTournaments = jest.spyOn(Tournament, "deleteMany").mockResolvedValue({ deletedCount: 2 });
            const mockBulkWrite = jest.spyOn(Tournament, "bulkWrite").mockResolvedValue({});

            const res = await wipeAndRestartTournamentSystem();
            expect(res.success).toBe(true);
            expect(res.clearedDiscoveryQueue).toBe(15);
            expect(res.clearedProposedTournaments).toBe(3);
            expect(res.purgedTournaments).toBe(2);
            expect(mockBulkWrite).not.toHaveBeenCalled();

            expect(mockDelQueue).toHaveBeenCalledWith({});
            expect(mockDelProposed).toHaveBeenCalledWith({});
            expect(mockDelTournaments).toHaveBeenCalled();

            Object.defineProperty(mongoose.connection, "readyState", { value: originalReadyState, configurable: true });
        });
    });

    describe("8. Admin Wipe & Restart API Endpoint", () => {
        test("POST /api/admin/tournaments/wipe-and-restart says when nothing was cleared", async () => {
            // No database here, so the reset fails.
            const adminToken = jwt.sign({ id: "650000000000000000000099", role: "admin" }, process.env.JWT_SECRET || "gmu_badminton_super_secret_key_2026");
            const res = await request(app).post("/api/admin/tournaments/wipe-and-restart").set("Authorization", `Bearer ${adminToken}`);
            expect(res.status).toBe(500);
            expect(res.body.message).toMatch(/could not be reset/i);
        });

        test("POST /api/admin/tournaments/wipe-and-restart rejects unauthenticated users", async () => {
            const res = await request(app).post("/api/admin/tournaments/wipe-and-restart");
            expect(res.status).toBe(401);
        });

        test("POST /api/admin/tournaments/wipe-and-restart rejects non-admin users", async () => {
            const res = await request(app)
                .post("/api/admin/tournaments/wipe-and-restart")
                .set("Authorization", `Bearer ${userToken}`);
            expect(res.status).toBe(403);
        });

        test("POST /api/admin/tournaments/wipe-and-restart succeeds for admin", async () => {
            const originalReadyState = mongoose.connection.readyState;
            Object.defineProperty(mongoose.connection, "readyState", { value: 1, configurable: true });

            jest.spyOn(DiscoveryQueue, "deleteMany").mockResolvedValue({ deletedCount: 8 });
            jest.spyOn(ProposedTournament, "deleteMany").mockResolvedValue({ deletedCount: 2 });
            jest.spyOn(Tournament, "deleteMany").mockResolvedValue({ deletedCount: 1 });
            jest.spyOn(Tournament, "countDocuments").mockResolvedValue(0);
            jest.spyOn(Tournament, "findOneAndUpdate").mockResolvedValue({});

            const res = await request(app)
                .post("/api/admin/tournaments/wipe-and-restart")
                .set("Authorization", `Bearer ${adminToken}`);

            expect(res.status).toBe(200);
            expect(res.body.message).toContain("wiped and restarted successfully");
            expect(res.body.result.clearedDiscoveryQueue).toBe(8);
            expect(res.body.result.purgedTournaments).toBe(1);

            Object.defineProperty(mongoose.connection, "readyState", { value: originalReadyState, configurable: true });
        });
    });

    describe("9. Past Tournament and Date Range Rejection Engine", () => {
        const { fallbackWebpageParser, fallbackRegexParser } = jest.requireActual("../utils/aiParser");

        test("fallbackWebpageParser rejects tournaments with past year in title (e.g. 2025 Capital NE Open)", () => {
            const raw = "Join the 2025 Capital NE Open Local Championships at Capital Badminton Academy Columbia MD.";
            const parsed = fallbackWebpageParser(raw, "https://capitalbadminton.com");
            expect(parsed.isValidDmvTournament).toBe(false);
        });

        test("fallbackWebpageParser rejects tournaments with past event dates (e.g. April 19-20, 2026)", () => {
            const raw = "Public VCU Open April 19-20, 2026 Location: Virginia Commonwealth University Richmond, VA Registration Ends March 13, 2026";
            const parsed = fallbackWebpageParser(raw, "https://facebook.com/groups/NOVAbadminton");
            expect(parsed.isValidDmvTournament).toBe(false);
        });

        test("fallbackRegexParser rejects captions with past year or past event dates", () => {
            const caption = "VCU Badminton 2025 Spring Open was held in Richmond, VA.";
            const parsed = fallbackRegexParser(caption);
            expect(parsed).toBeNull();
        });
    });
});
