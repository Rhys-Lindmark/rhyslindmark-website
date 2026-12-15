// Vendored from github.com/mintlify/agent-traffic (MIT License, Copyright (c) Mintlify),
// data/agents.json and data/http-clients.json, last verified upstream 2026-10-23.
// Compacted to id, category (c), kind (k) and user-agent regexes (ua).
// Refresh: re-download those two files and regenerate this one (see auto-devrel PLAYBOOK).
export const AGENTS = [
{
"id": "claude-code",
"c": "agent",
"k": "coding",
"ua": [
"^Claude-User \\(claude-code/(?<version>[\\d.]+)",
"^claude-code/(?<version>[\\d.]+)"
]
},
{
"id": "github-copilot",
"c": "agent",
"k": "coding",
"ua": [
"\\bGitHubCopilot[\\w-]*"
]
},
{
"id": "opencode",
"c": "agent",
"k": "coding",
"ua": [
"\\bOpenCode-User/",
"^opencode[/-]"
]
},
{
"id": "gemini-cli",
"c": "agent",
"k": "coding",
"ua": [
"\\bGoogleAgent-URLContext\\b"
]
},
{
"id": "antigravity",
"c": "agent",
"k": "coding",
"ua": [
"\\bGoogle-Jetski-Antigravity\\b"
]
},
{
"id": "zcode",
"c": "agent",
"k": "coding",
"ua": [
"\\bZCode-WebFetch/"
]
},
{
"id": "deepseek-harness",
"c": "agent",
"k": "coding",
"ua": [
"^deepseek-harness/"
]
},
{
"id": "chatgpt-user",
"c": "agent",
"k": "assistant",
"ua": [
"\\bChatGPT-User/"
]
},
{
"id": "chatgpt-agent",
"c": "agent",
"k": "browser",
"ua": []
},
{
"id": "claude-user",
"c": "agent",
"k": "assistant",
"ua": [
"compatible; Claude-User/",
"^Claude-User$",
"\\bClaude-Web\\b"
]
},
{
"id": "perplexity-user",
"c": "agent",
"k": "assistant",
"ua": [
"\\bPerplexity-User/",
"\\bPerplexityUser/"
]
},
{
"id": "mistralai-user",
"c": "agent",
"k": "assistant",
"ua": [
"\\bMistralAI-User/"
]
},
{
"id": "duckassistbot",
"c": "agent",
"k": "assistant",
"ua": [
"\\bDuckAssistBot/"
]
},
{
"id": "google-notebooklm",
"c": "agent",
"k": "assistant",
"ua": [
"\\bGoogle-NotebookLM\\b"
]
},
{
"id": "google-agent",
"c": "agent",
"k": "browser",
"ua": [
"\\bGoogle-Agent\\b"
]
},
{
"id": "exa-user",
"c": "agent",
"k": "assistant",
"ua": [
"\\bExaUser/"
]
},
{
"id": "grok-agent",
"c": "agent",
"k": "assistant",
"ua": [
"\\bgrok-agent/"
]
},
{
"id": "meta-externalfetcher",
"c": "agent",
"k": "assistant",
"ua": [
"\\bmeta-externalfetcher/"
]
},
{
"id": "amazon-quick",
"c": "agent",
"k": "assistant",
"ua": [
"^amazon-Quick-on-behalf-of-(?<tenant>[\\w-]+)"
]
},
{
"id": "amazon-agentcore-browser",
"c": "agent",
"k": "browser",
"ua": [
"\\bAmazon-Bedrock-AgentCore-Browser\\b"
]
},
{
"id": "minimax-agent",
"c": "agent",
"k": "assistant",
"ua": [
"^MiniMaxAgent\\b"
]
},
{
"id": "browserbase",
"c": "agent",
"k": "browser",
"ua": []
},
{
"id": "manus",
"c": "agent",
"k": "browser",
"ua": []
},
{
"id": "cursor",
"c": "agent",
"k": "coding",
"ua": [
"^Cursor/(?<version>[\\d.]+) \\(",
"\\bCursor/(?<version>[\\d.]+) Chrome/[\\d.]+ Electron/"
]
},
{
"id": "qoder",
"c": "agent",
"k": "coding",
"ua": [
"^qodercli(cn)?/(?<version>[\\d.]+)"
]
},
{
"id": "kiro",
"c": "agent",
"k": "coding",
"ua": [
"^KiroServer/"
]
},
{
"id": "augment",
"c": "agent",
"k": "coding",
"ua": [
"^Augment-WebFetch/"
]
},
{
"id": "qwen-code",
"c": "agent",
"k": "coding",
"ua": [
"^QwenCode/(?<version>[\\d.]+)"
]
},
{
"id": "shap-user",
"c": "agent",
"k": "assistant",
"ua": [
"\\bShap-User/"
]
},
{
"id": "kimi-user",
"c": "agent",
"k": "assistant",
"ua": [
"\\bKimi-User/"
]
},
{
"id": "liner-user",
"c": "agent",
"k": "assistant",
"ua": [
"\\bLiner-User/"
]
},
{
"id": "gemini-deep-research",
"c": "agent",
"k": "assistant",
"ua": [
"\\bGemini-Deep-Research\\b"
]
},
{
"id": "amzn-user",
"c": "agent",
"k": "assistant",
"ua": [
"\\bAmzn-User/"
]
},
{
"id": "kagi-fetcher",
"c": "agent",
"k": "assistant",
"ua": [
"^kagi-fetcher\\b"
]
},
{
"id": "tabstack",
"c": "agent",
"k": "assistant",
"ua": [
"^Mozilla-Tabstack/"
]
},
{
"id": "gptbot",
"c": "ai-crawler",
"k": "training",
"ua": [
"\\bGPTBot/"
]
},
{
"id": "claudebot",
"c": "ai-crawler",
"k": "training",
"ua": [
"\\bClaudeBot/",
"^claudebot$",
"^anthropic-ai$"
]
},
{
"id": "meta-externalagent",
"c": "ai-crawler",
"k": "training",
"ua": [
"\\bmeta-externalagent/"
]
},
{
"id": "bytespider",
"c": "ai-crawler",
"k": "training",
"ua": [
"\\bBytespider\\b"
]
},
{
"id": "ccbot",
"c": "ai-crawler",
"k": "training",
"ua": [
"\\bCCBot/"
]
},
{
"id": "cohere-ai",
"c": "ai-crawler",
"k": "training",
"ua": [
"\\bcohere-ai\\b",
"\\bcohere-training-data-crawler\\b"
]
},
{
"id": "amazonbot",
"c": "ai-crawler",
"k": "training",
"ua": [
"\\bAmazonbot/"
]
},
{
"id": "googleother",
"c": "ai-crawler",
"k": "training",
"ua": [
"\\bGoogleOther\\b"
]
},
{
"id": "elevenlabs-crawler",
"c": "ai-crawler",
"k": "training",
"ua": [
"\\bElevenlabsCrawler/"
]
},
{
"id": "oai-searchbot",
"c": "ai-crawler",
"k": "ai-search",
"ua": [
"\\bOAI-SearchBot/"
]
},
{
"id": "claude-searchbot",
"c": "ai-crawler",
"k": "ai-search",
"ua": [
"\\bClaude-SearchBot/"
]
},
{
"id": "perplexitybot",
"c": "ai-crawler",
"k": "ai-search",
"ua": [
"\\bPerplexityBot/"
]
},
{
"id": "exa-searchbot",
"c": "ai-crawler",
"k": "ai-search",
"ua": [
"\\bExaSearchBot/"
]
},
{
"id": "shapbot",
"c": "ai-crawler",
"k": "ai-search",
"ua": [
"\\bShapBot/"
]
},
{
"id": "youbot",
"c": "ai-crawler",
"k": "ai-search",
"ua": [
"\\bYouBot\\b"
]
},
{
"id": "amazon-bedrock-kb",
"c": "ai-crawler",
"k": "ingest",
"ua": [
"^amazon-bedrock-knowledgebase-on-behalf-of-(?<tenant>[\\w-]+)"
]
},
{
"id": "amazon-kendra",
"c": "ai-crawler",
"k": "ingest",
"ua": [
"^amazon-kendra\\b"
]
},
{
"id": "google-cloudvertexbot",
"c": "ai-crawler",
"k": "ingest",
"ua": [
"\\bGoogle-CloudVertexBot\\b"
]
},
{
"id": "kimibot",
"c": "ai-crawler",
"k": "training",
"ua": [
"\\bKimiBot/"
]
},
{
"id": "mistralai-training",
"c": "ai-crawler",
"k": "training",
"ua": [
"\\bMistralAI-Training/"
]
},
{
"id": "facebookbot",
"c": "ai-crawler",
"k": "training",
"ua": [
"\\bFacebookBot/"
]
},
{
"id": "ai2bot",
"c": "ai-crawler",
"k": "training",
"ua": [
"\\bAi2Bot(-Dolma)?\\b"
]
},
{
"id": "clueweb",
"c": "ai-crawler",
"k": "training",
"ua": [
"^ClueWeb-Crawler/"
]
},
{
"id": "training-datasets",
"c": "ai-crawler",
"k": "training",
"ua": [
"\\bTimpibot/",
"^ICC-Crawler/",
"\\bVelenPublicWebCrawler\\b",
"\\bDiffbot/",
"\\bimg2(dataset|downloader)\\b",
"\\blaion-huggingface-processor\\b",
"^webzio-extended\\b",
"\\bImagesiftBot\\b",
"\\bSBIntuitionsBot/"
]
},
{
"id": "kimi-searchbot",
"c": "ai-crawler",
"k": "ai-search",
"ua": [
"\\bKimi-SearchBot/"
]
},
{
"id": "mistralai-index",
"c": "ai-crawler",
"k": "ai-search",
"ua": [
"\\bMistralAI-Index/"
]
},
{
"id": "linerbot",
"c": "ai-crawler",
"k": "ai-search",
"ua": [
"\\bLinerBot/"
]
},
{
"id": "amzn-searchbot",
"c": "ai-crawler",
"k": "ai-search",
"ua": [
"\\bAmzn-SearchBot/"
]
},
{
"id": "phindbot",
"c": "ai-crawler",
"k": "ai-search",
"ua": [
"\\bPhindBot\\b"
]
},
{
"id": "linkupbot",
"c": "ai-crawler",
"k": "ai-search",
"ua": [
"\\bLinkupBot/"
]
},
{
"id": "tavilybot",
"c": "ai-crawler",
"k": "ai-search",
"ua": [
"\\bTavilyBot\\b"
]
},
{
"id": "context7",
"c": "ai-crawler",
"k": "ingest",
"ua": [
"^Context7-Crawler/"
]
},
{
"id": "firecrawl",
"c": "ai-crawler",
"k": "ingest",
"ua": [
"\\bFirecrawlAgent\\b"
]
},
{
"id": "cloudflare-ai-search",
"c": "ai-crawler",
"k": "ingest",
"ua": [
"^Cloudflare-(AutoRAG|AI-Search)\\b"
]
},
{
"id": "azure-ai-searchbot",
"c": "ai-crawler",
"k": "ingest",
"ua": [
"\\bAzureAI-SearchBot/"
]
},
{
"id": "amazon-qbusiness",
"c": "ai-crawler",
"k": "ingest",
"ua": [
"^amazon-QBusiness\\b"
]
},
{
"id": "atlassian-bot",
"c": "ai-crawler",
"k": "ingest",
"ua": [
"\\batlassian-bot\\b"
]
},
{
"id": "googlebot",
"c": "crawler",
"k": "search",
"ua": [
"\\bGooglebot(-Image|-Video|-News|-Mobile)?/"
]
},
{
"id": "bingbot",
"c": "crawler",
"k": "search",
"ua": [
"\\bbingbot/"
]
},
{
"id": "applebot",
"c": "crawler",
"k": "search",
"ua": [
"\\bApplebot/"
]
},
{
"id": "duckduckbot",
"c": "crawler",
"k": "search",
"ua": [
"\\bDuckDuckBot\\b"
]
},
{
"id": "yandexbot",
"c": "crawler",
"k": "search",
"ua": [
"\\bYandex(Bot|MobileBot|Images|News|Webmaster|AccessibilityBot|RenderResourcesBot)/"
]
},
{
"id": "baiduspider",
"c": "crawler",
"k": "search",
"ua": [
"\\bBaiduspider(-render)?/"
]
},
{
"id": "yisouspider",
"c": "crawler",
"k": "search",
"ua": [
"\\bYisouSpider\\b"
]
},
{
"id": "sogou",
"c": "crawler",
"k": "search",
"ua": [
"\\bSogou web spider/"
]
},
{
"id": "petalbot",
"c": "crawler",
"k": "search",
"ua": [
"\\bPetalBot\\b"
]
},
{
"id": "meta-webindexer",
"c": "crawler",
"k": "search",
"ua": [
"\\bmeta-webindexer/"
]
},
{
"id": "seznambot",
"c": "crawler",
"k": "search",
"ua": [
"\\bSeznamBot/"
]
},
{
"id": "coveobot",
"c": "crawler",
"k": "search",
"ua": [
"\\bCoveobot/"
]
},
{
"id": "google-inspectiontool",
"c": "crawler",
"k": "search",
"ua": [
"\\bGoogle-InspectionTool/"
]
},
{
"id": "tiktokspider",
"c": "crawler",
"k": "search",
"ua": [
"\\bTikTokSpider\\b"
]
},
{
"id": "coccoc",
"c": "crawler",
"k": "search",
"ua": [
"\\b(image\\.?)?coccoc/"
]
},
{
"id": "ibou",
"c": "crawler",
"k": "search",
"ua": [
"\\bibou-search/"
]
},
{
"id": "algolia-crawler",
"c": "crawler",
"k": "search",
"ua": [
"\\bAlgolia Crawler\\b"
]
},
{
"id": "ahrefsbot",
"c": "bot",
"k": "seo",
"ua": [
"\\bAhrefs(Bot|SiteAudit)/"
]
},
{
"id": "semrushbot",
"c": "bot",
"k": "seo",
"ua": [
"\\bSemrushBot\\b",
"\\bSiteAuditBot/"
]
},
{
"id": "seo-crawlers",
"c": "bot",
"k": "seo",
"ua": [
"\\bBarkrowler/",
"\\bScreaming Frog SEO Spider/",
"\\bDataForSeoBot/",
"\\bSERankingBacklinksBot\\b",
"\\bMJ12bot/",
"\\bDotBot/",
"\\bBLEXBot/",
"\\bserpstatbot/",
"\\bHubSpot Crawler\\b"
]
},
{
"id": "link-previews",
"c": "bot",
"k": "preview",
"ua": [
"\\bfacebookexternalhit/",
"\\bSlackbot-LinkExpanding\\b",
"\\bTwitterbot/",
"\\bDiscordbot/",
"\\bLinkedInBot/",
"\\bTelegramBot\\b",
"\\bWhatsApp\\b",
"^Facebot/",
"\\bBingPreview/",
"\\bSkypeUriPreview\\b",
"\\bgooglemessages/",
"\\bGoogleImageProxy\\b",
"\\bGoogle Web Preview\\b"
]
},
{
"id": "ad-verification",
"c": "bot",
"k": "ads",
"ua": [
"\\bAdsBot-Google(-Mobile)?\\b",
"\\bmeta-externalads/",
"\\bOAI-AdsBot/",
"\\bGoogle-Adwords\\b",
"(^|[(;,] ?)Mediapartners-Google\\b",
"^Google-Display-Ads-Bot\\b",
"\\bGoogle-Ads-Conversions\\b"
]
},
{
"id": "monitors",
"c": "bot",
"k": "monitor",
"ua": [
"^lychee/",
"^Consul Health Check$",
"\\bUptimeRobot/",
"\\bPingdom\\b",
"\\bStatusCake\\b",
"\\bChecklyHQ\\b",
"\\bDatadog/Synthetics\\b",
"\\bGoogle-Site-Verification/",
"\\bGoogle Page Speed Insights\\b",
"\\bGoogle Search Console\\b",
"\\bGoogle-Structured-Data-Testing-Tool\\b",
"\\bCloudflareObservatory/",
"\\bCatchpoint\\b"
]
},
{
"id": "security-scanners",
"c": "bot",
"k": "scanner",
"ua": [
"\\bDetectify\\b",
"\\bCensysInspect/",
"\\bNuclei\\b",
"\\bzgrab/",
"\\bAcunetix\\b"
]
},
{
"id": "archivers",
"c": "bot",
"k": "archiver",
"ua": [
"\\barchive\\.org_bot\\b",
"\\bia_archiver\\b",
"^Turnitin\\b"
]
},
{
"id": "feedfetcher-google",
"c": "bot",
"k": "feed",
"ua": [
"^FeedFetcher-Google\\b"
]
}
];
export const HTTP_CLIENTS = [
{
"id": "axios",
"k": "http-client",
"ua": "^axios/"
},
{
"id": "curl",
"k": "http-client",
"ua": "^curl/"
},
{
"id": "Wget",
"k": "http-client",
"ua": "^Wget/"
},
{
"id": "Node.js",
"k": "http-client",
"ua": "^(node|undici|node-fetch)(/|$)"
},
{
"id": "Bun",
"k": "http-client",
"ua": "^Bun/"
},
{
"id": "Deno",
"k": "http-client",
"ua": "^Deno/"
},
{
"id": "Python requests",
"k": "http-client",
"ua": "^python-requests/"
},
{
"id": "Python httpx",
"k": "http-client",
"ua": "^python-httpx/"
},
{
"id": "Python urllib",
"k": "http-client",
"ua": "^Python-urllib/"
},
{
"id": "Python aiohttp",
"k": "http-client",
"ua": "^Python/[\\d.]+ aiohttp/"
},
{
"id": "Go net/http",
"k": "http-client",
"ua": "^Go-http-client/"
},
{
"id": "OkHttp",
"k": "http-client",
"ua": "^okhttp/"
},
{
"id": "Java",
"k": "http-client",
"ua": "^(Java/|Apache-HttpClient/)"
},
{
"id": "Guzzle",
"k": "http-client",
"ua": "^GuzzleHttp/"
},
{
"id": "Rust reqwest",
"k": "http-client",
"ua": "^reqwest/"
},
{
"id": "lua-resty-http",
"k": "http-client",
"ua": "^lua-resty-http/"
},
{
"id": "Colly",
"k": "http-client",
"ua": "^colly\\b"
},
{
"id": "Scrapy",
"k": "http-client",
"ua": "\\bScrapy/"
},
{
"id": "n8n",
"k": "http-client",
"ua": "^n8n$"
},
{
"id": "Postman",
"k": "http-client",
"ua": "^PostmanRuntime/"
},
{
"id": "Headless Chrome",
"k": "headless",
"ua": "\\bHeadlessChrome/"
},
{
"id": "PhantomJS",
"k": "headless",
"ua": "\\bPhantomJS/"
},
{
"id": "Playwright",
"k": "headless",
"ua": "\\bPlaywright/"
},
{
"id": "PowerShell",
"k": "http-client",
"ua": "PowerShell/"
},
{
"id": "Ruby",
"k": "http-client",
"ua": "^Ruby$"
},
{
"id": "got",
"k": "http-client",
"ua": "^got\\b"
},
{
"id": "libwww-perl",
"k": "http-client",
"ua": "\\blibwww-perl/"
},
{
"id": "aria2",
"k": "http-client",
"ua": "^aria2/"
},
{
"id": "HTTrack",
"k": "http-client",
"ua": "\\bHTTrack\\b"
},
{
"id": "Crawl4AI",
"k": "http-client",
"ua": "^crawl4ai"
},
{
"id": "Apple CFNetwork (native app)",
"k": "http-client",
"ua": "\\bCFNetwork/"
},
{
"id": "Android Dalvik (native app)",
"k": "http-client",
"ua": "\\bDalvik/"
},
{
"id": "Amazon CloudFront",
"k": "http-client",
"ua": "^Amazon CloudFront$"
},
{
"id": "Vercel Edge Functions",
"k": "http-client",
"ua": "^Vercel Edge Functions$"
},
{
"id": "Google Cloud Scheduler and Tasks",
"k": "http-client",
"ua": "^Google-Cloud-(Scheduler|Tasks)$"
}
];
