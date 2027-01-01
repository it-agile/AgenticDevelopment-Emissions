/* ==========================================================================
   Agentic Coding – Emissionsrechner
   Rechnet vollständig lokal im Browser. Keine Abhängigkeiten.
   ========================================================================== */

(function () {
  "use strict";

  /* ------------------------------------------------------------------
   * Referenzen & Konstanten
   * ------------------------------------------------------------------ */
  const $ = (id) => document.getElementById(id);

  const el = {
    tokens: $("tokens"),
    period: $("period"),
    tokenCost: $("token-cost"),
    tokenCostApply: $("token-cost-apply"),
    costDialog: $("cost-dialog"),
    costOpen: $("token-cost-open"),
    costClose: $("cost-close"),
    costPeriod: $("cost-period"),
    tokensInCache: $("tokens-cache"),
    tokensOut: $("tokens-out"),
    workdays: $("workdays"),
    model: $("model"),
    customKwh: $("custom-kwh"),
    customModelField: $("custom-model-field"),
    region: $("region"),
    pueRange: $("pue-range"),
    pueValue: $("pue-value"),
    regionTrain: $("region-train"),
    infraShare: $("infra-share"),
    infraShareValue: $("infra-share-value"),
    offsetOptions: $("offset-options"),
    srcDialog: $("src-dialog"),
    srcTitle: $("src-title"),
    srcFactor: $("src-factor"),
    srcRef: $("src-ref"),
    srcList: $("src-list"),
    srcNote: $("src-note"),
    srcClose: $("src-close"),
    referencesOpen: $("references-open"),
    referencesDialog: $("references-dialog"),
    referencesClose: $("references-close"),
    referencesList: $("references-list"),
    imprintOpen: $("imprint-open"),
    imprintDialog: $("imprint-dialog"),
    imprintClose: $("imprint-close"),
    privacyOpen: $("privacy-open"),
    privacyDialog: $("privacy-dialog"),
    privacyClose: $("privacy-close"),
  };

  // Vergleichswerte (kg CO₂e je Einheit) – übliche Größenordnungen
  const EQUIV = {
    carKm: 0.166,       // Benziner-Pkw, kg CO₂e/km
    flightKm: 0.25,     // Kurz-/Mittelstrecke inkl. Klimawirkung, kg CO₂e/Pkm
    laptop: 330,        // kg CO₂e pro Laptop (Herstellung inkl. Lieferkette)
    phoneCharge: 0.008, // kg CO₂e pro Smartphone-Ladung
    burger: 3.0,        // kg CO₂e pro Rindfleisch-Burger
    streamHour: 0.055,  // kg CO₂e pro Stunde Videostreaming
  };

  // Kompensationsvarianten aus spec/kompensation.md (Stand Dezember 2026)
  const OFFSET_METHODS = [
    {
      key: "afforestation",
      name: "Bäume pflanzen (Aufforstung)",
      providers: [
        {
          label: "ForTomorrow gGmbH",
          url: "https://www.fortomorrow.eu/de/klima-abo/",
          summary: "Gemeinnütziger Klimaschutz-Anbieter aus Berlin – pflanzt klimaresistente Mischwälder in Deutschland.",
          numbers: "Aufforstung: 42,86 €/t – ForTomorrow, Preiskonfiguration des Spendenformulars (Klima-Abo, amountPerTonneAfforestation 42,86 €, 5 Bäume/t).",
        },
      ],
      price: 42.86,
      priceMin: 42.86,
      priceMax: 42.86,
      note: "Klimaresistente Mischwälder in Deutschland – CO₂-Bindung über Jahrzehnte.",
    },
    {
      key: "eu-allowances",
      name: "Emissionsrechte stilllegen (EU-ETS)",
      providers: [
        {
          label: "ForTomorrow gGmbH",
          url: "https://www.fortomorrow.eu/de/emissionsrechte/",
          summary: "Gemeinnütziger Klimaschutz-Anbieter – kauft EU-Emissionsrechte und löscht sie dauerhaft.",
          numbers: "EU-ETS: 119 €/t – ForTomorrow, Preiskonfiguration des Spendenformulars (amountPerTonneEUAs 119 €); Methode: Abschnitte „Der verpflichtende Markt“ und „Die notwendige Zusätzlichkeit“.",
        },
      ],
      price: 119.0,
      priceMin: 119.0,
      priceMax: 119.0,
      note: "EU-Emissionsrechte werden gekauft und dauerhaft gelöscht – sofortige, EU-weit verifizierte Wirkung.",
    },
    {
      key: "biochar",
      name: "Pflanzenverkohlung (Biochar)",
      providers: [
        {
          label: "Novocarbo",
          url: "https://novocarbo.com/carbon-removal/",
          summary: "Anbieter von Pflanzenkohle (Biochar) aus Restbiomasse.",
          numbers: "1 t Pflanzenkohle bindet ≈ 2,5–2,8 t CO₂ – FAQ „How does Biochar Carbon Removal capture and store CO₂?“.",
        },
        {
          label: "Carbonfuture",
          url: "https://www.carbonfuture.earth/",
          summary: "Marktplatz für zertifizierte Pflanzenkohle-Senken.",
          numbers: "Anbieterkarte mit deutschen Projekten (u. a. Bionero, ASF Freiburg, Carbuna) – Buyers-Seite, Abschnitt „Carbon Removal Credits You Can Trust“.",
        },
        {
          label: "Circular Carbon",
          url: "https://circular-carbon.com/",
          summary: "Anbieter von Pflanzenkohle-Zertifikaten.",
          numbers: "Anbieterangaben – Website beim Abruf nicht erreichbar, daher keine Fundstelle geprüft.",
        },
      ],
      price: 125.0,
      priceMin: 100.0,
      priceMax: 200.0,
      note: "Pflanzenkohle bindet CO₂ dauerhaft (Jahrhunderte). Marktmittelwert; Buchung B2B auf Anfrage.",
    },
  ];

  const DEFAULT_OFFSET_KEY = "eu-allowances";

  // Stromverbrauch-Grenzen je Token-Typ (Faktoren aus
  // spec/emissionen-pro-mio-token.md, Abschnitt 3.1) – bezogen auf den
  // Stromverbrauch pro Mio. Input-Token im Prefill (Modellklasse).
  const TOKEN_KWH_BOUNDS = [
    { energyKey: "in", minId: "kwh-in-min", maxId: "kwh-in-max", factorMin: 1.0, factorMax: 2.5 },
    {
      energyKey: "inCache",
      minId: "kwh-in-cache-min",
      maxId: "kwh-in-cache-max",
      factorMin: 0.05,
      factorMax: 0.25,
    },
    { energyKey: "out", minId: "kwh-out-min", maxId: "kwh-out-max", factorMin: 2.0, factorMax: 5.0 },
  ];

  // Typische API-Preise je Modellklasse (€ pro Mio. Token, Stand Dezember 2026) –
  // Preis-Proxy für die Rückrechnung aus „Token-Kosten“
  // (spec/emissionen-pro-mio-token.md, Abschnitt 3.2)
  const MODEL_TOKEN_PRICES = {
    "0.15": { in: 0.1, inCache: 0.025, out: 0.4 },
    "0.7": { in: 0.55, inCache: 0.14, out: 2.2 },
    "3.0": { in: 2.5, inCache: 0.63, out: 10.0 },
    "4.5": { in: 10.0, inCache: 2.5, out: 40.0 },
  };

  // Arbeitstage je Zeitraum für die Umrechnung der Token-Angaben
  const PERIOD_DAYS = { week: 5, month: 21 };

  // Wie viele Arbeitstage stecken in einem Zeitraum-Schlüssel?
  function daysForPeriod(key) {
    if (key === "week") return PERIOD_DAYS.week;
    if (key === "month") return PERIOD_DAYS.month;
    if (key === "year") return Math.max(1, num("workdays"));
    return 1;
  }

  // Ist ein Zeitraum gewählt? (Beim Start ist keiner vorausgewählt.)
  function hasPeriod() {
    return el.period.value !== "";
  }

  // Wie viele Arbeitstage stecken im gewählten Zeitraum?
  function periodDays() {
    return daysForPeriod(el.period.value);
  }

  // Arbeitstage des zuletzt dargestellten Zeitraums (für die Umrechnung)
  let lastPeriodDays = null;

  // Ohne gewählten Zeitraum sind die Token-Felder gesperrt und leer
  function syncPeriodLock() {
    const locked = !hasPeriod();
    [el.tokens, el.tokensInCache, el.tokensOut].forEach((input) => {
      input.disabled = locked;
      if (locked) input.value = "";
    });
    el.costOpen.disabled = locked;
    el.tokenCostApply.disabled = locked || !(num("token-cost") > 0);
    const hint = $("period-hint");
    if (hint) {
      hint.textContent = locked
        ? "Bitte zuerst einen Zeitraum wählen – danach sind die Token-Felder freigegeben."
        : "Berechnungen mit 5 Arbeitstagen / Woche und 21 Arbeitstagen / Monat";
    }
  }

  // Bei Wechsel des Zeitraums Token-Mengen mitziehen
  function convertPeriodValues() {
    const days = periodDays();
    if (!hasPeriod() || !lastPeriodDays || lastPeriodDays === days) return;

    const factor = days / lastPeriodDays;
    const scale = (e) => {
      const v = parseFloat(e.value);
      if (!Number.isFinite(v) || v === 0) return;
      e.value = String(Math.round(v * factor * 100) / 100);
    };

    [el.tokens, el.tokensInCache, el.tokensOut].forEach(scale);
    el.tokenCostApply.disabled = !hasPeriod() || !(num("token-cost") > 0);
  }

  const PERIOD_LABELS = { day: "Tag", week: "Woche", month: "Monat", year: "Jahr" };

  function labelForPeriod(key) {
    return PERIOD_LABELS[key] || "";
  }

  // Bezeichnung des gewählten Zeitraums
  function periodLabel() {
    return labelForPeriod(el.period.value);
  }

  // Token-Mengen gelten nur mit gewähltem Zeitraum
  function tokenAmount(id) {
    return hasPeriod() ? Math.max(0, num(id)) : 0;
  }

  // Standard-Token-Mix (Verhältnis 2 : 30 : 1) für die Rückrechnung
  const DEFAULT_TOKEN_MIX = { in: 2, inCache: 30, out: 1 };

  // Quellen je Token-Typ für die Stromverbrauchs-Schätzung
  // (spec/emissionen-pro-mio-token.md, Abschnitte 3 und 3.1)
  const TOKEN_SOURCES = {
    in: {
      title: "Input (ungecacht) – Stromverbrauch",
      factor:
        "Startwert 1,0–2,5 × Bezugswert: Prefill (1,0) plus Cache-Write-Zuschlag. " +
        "Anthropic berechnet für Cache-Write 1,25 × des Input-Preises, OpenAI bis zu 2,5 ×. " +
        "Der Bezugswert entspricht dem Verbrauch pro 1 Mio. Input-Token im Prefill.",
      sources: [
        {
          label: "Anthropic: Prompt Caching – Cache-Write kostet 1,25 × des Input-Preises",
          url: "https://docs.anthropic.com/en/docs/build-with-claude/prompt-caching",
          summary: "Dokumentation der Prompt-Caching-Preise von Anthropic. Cache-Write (neuer Kontext wird verarbeitet und gespeichert) kostet einen Aufschlag auf den Input-Preis.",
          numbers: "Cache-Write = 1,25 × Input-Preis – Anthropic, Prompt Caching, Abschnitt „Pricing“ (5-Minuten-TTL) – untere Grenze des Faktors 1,0–2,5 für ungecachten Input.",
        },
        {
          label: "OpenAI: Prompt Caching – Cache-Write-Zuschlag bis zu 2,5 ×",
          url: "https://platform.openai.com/docs/guides/prompt-caching",
          summary: "Dokumentation der Prompt-Caching-Preise von OpenAI.",
          numbers: "Cache-Write-Zuschlag bis zu 2,5 × – OpenAI, Prompt Caching, Abschnitt „How caching works“ – obere Grenze des Faktors 1,0–2,5.",
        },
        {
          label: "Kaplan et al. (2020): Scaling Laws for Neural Language Models – Rechenaufwand ≈ 2 × Parameter pro Token (Prefill)",
          url: "https://arxiv.org/abs/2001.08361",
          summary: "Begründet die Scaling Laws für Sprachmodelle und liefert die Standard-Abschätzung des Rechenaufwands pro Token.",
          numbers: "FLOPs ≈ 2 × Parameterzahl pro Token (Prefill und Decode) – Kaplan et al. (2020), Abschnitt 2.1, Gl. 2.2 & Tabelle 1, S. 6; Grundlage des Annahme-Sets C.",
        },
        {
          label: "Luccioni, Jernite & Strubell (2024): Power Hungry Processing – Energie pro Inferenz-Aufgabe nach Modellklasse",
          url: "https://arxiv.org/abs/2311.16863",
          summary: "Eine der ersten empirischen Studien zur Energie von LLM-Inferenz – misst Energie und Emissionen pro Inferenz-Aufgabe für verschiedene Modellgrößen.",
          numbers: "Basis der kWh/Mio.-Token-Klassenwerte (Klein 0,15 · Mittel 0,7 · Groß 3,0 · Frontier 4,5) – Luccioni et al. (2024), Abschnitt 4.1 & Tabelle 2, S. 5–6 (Energie pro 1.000 Inferenzen je Aufgabe).",
        },
      ],
    },
    inCache: {
      title: "Cached Input (Cache-Read) – Stromverbrauch",
      factor:
        "Startwert 0,05–0,25 × Bezugswert: Cache-Read – der Prefill entfällt weitgehend, " +
        "nur Cache-Lesen und Aufmerksamkeit bleiben.",
      sources: [
        {
          label: "Anthropic: Prompt Caching – Cache-Read kostet 0,1 × des Input-Preises (teils 0,025–0,05 ×)",
          url: "https://docs.anthropic.com/en/docs/build-with-claude/prompt-caching",
          summary: "Dokumentation der Prompt-Caching-Preise von Anthropic.",
          numbers: "Cache-Read = 0,1 × Input-Preis – Anthropic, Prompt Caching, Abschnitt „Pricing“; teils 0,025–0,05 × – Basis des Faktors 0,05–0,25 für gecachten Input.",
        },
        {
          label: "OpenAI: Prompt Caching – gecachter Input bis zu 95 % günstiger (≈ 0,05 ×)",
          url: "https://platform.openai.com/docs/guides/prompt-caching",
          summary: "Dokumentation der Prompt-Caching-Preise von OpenAI.",
          numbers: "Cache-Read bis ≈ 0,05 × (95 % Rabatt) – OpenAI, Prompt Caching, Abschnitt „How caching works“ (Multiplikatoren-Tabelle); untere Grenze des Faktors 0,05–0,25.",
        },
        {
          label: "Energy Considerations of LLM Inference (2025) – Prefill-Energie skaliert mit der Input-Länge",
          url: "https://arxiv.org/abs/2504.17674",
          summary: "Misst Prefill- und Decode-Energie bei variierender Sequenzlänge.",
          numbers: "Prefill-Energie wächst mit der Input-Sequenzlänge (Abschnitt 3.1, S. 4) – gecachter Kontext vermeidet diesen Anteil.",
        },
      ],
    },
    out: {
      title: "Output – Stromverbrauch",
      factor:
        "Startwert 2,0–5,0 × Bezugswert: Decode ist speichergebunden und " +
        "verbraucht pro Token deutlich mehr Energie als Prefill.",
      sources: [
        {
          label: "Energy Considerations of LLM Inference (2025) – Decode energieintensiver als Prefill; FLOPs-Schätzungen unterschätzen die reale Energie",
          url: "https://arxiv.org/abs/2504.17674",
          summary: "Untersucht die Energie von Prefill und Decode in der LLM-Inferenz.",
          numbers: "Decode ist energieintensiver als Prefill – arXiv:2504.17674, Abb. 2, S. 3, und Abschnitt 3.1, S. 4.",
        },
        {
          label: "Energy Scaling of LLM Inference Across Context Lengths (2026) – Energie der Decode-Phase",
          url: "https://arxiv.org/abs/2608.25096",
          summary: "Misst die Energie der Decode-Phase über verschiedene Kontextlängen und Aufmerksamkeits-Architekturen.",
          numbers: "Energie der Decode-Phase – arXiv:2608.25096, Abstract (S. 1), Abschnitt IV.A (S. 4) und Abschnitt IV.C (S. 5).",
        },
        {
          label: "API-Preise als Proxy für das Input/Output-Verhältnis (Output ≈ 4–5 × Input): OpenAI- und Anthropic-Preislisten",
          url: "https://platform.openai.com/docs/pricing",
          summary: "Öffentliche Preislisten dienen als indirekter Hinweis auf das Energieverhältnis von Output zu Input (Preis-Proxy, kein Messwert).",
          numbers: "Output ≈ 4–5 × Input (OpenAI GPT-4o-Klasse ≈ 4×, Anthropic Claude ≈ 5×) – Basis des Output-Faktors 2–5 ×.",
        },
      ],
    },
    messung: {
      title: "Token-Verbrauch messen",
      intro:
        "Token fallen in drei Quellen an: in der Antwort der Modell-API (usage-Felder " +
        "wie prompt_tokens, completion_tokens und Cache-Treffer), in den Abrechnungs- " +
        "und Nutzungs-Dashboards der Anbieter oder in Logs eines Gateways bzw. einer " +
        "Observability-Plattform. Für Coding-Harnesses wie Claude Code oder pi gibt es " +
        "Tools und Plugins, die diese Logs direkt auswerten. Für belastbare Werte mehrere " +
        "Tage messen und auf den Zeitraum umrechnen, den Sie oben gewählt haben.",
      sources: [
        { group: "Direkt in der Harness" },
        {
          label: "pi – Token-Verbrauch und Kosten pro Session im Footer und in /session",
          url: "https://pi.dev/docs",
          summary: "Coding-Harness; zeigt Token-Verbrauch und Kosten pro Session direkt an.",
        },
        {
          label: "Claude Code – /cost zeigt Kosten und Token-Verbrauch der Session",
          url: "https://docs.claude.com/en/docs/claude-code/costs",
          summary: "Coding-Harness; /cost zeigt Kosten und Token-Verbrauch der Session.",
        },
        { group: "Plugins & Dashboards für Coding-Harnesses" },
        {
          label:
            "Token & CO₂ Dashboard (neuland) – selbst gehostetes Dashboard für Claude Code, " +
            "GitHub Copilot und OpenCode, inkl. CO₂-Schätzung",
          url: "https://tokendashboard.neuland-bfi.de/",
          summary: "Selbst gehostetes Dashboard für Claude Code, GitHub Copilot und OpenCode – inklusive CO₂-Schätzung.",
        },
        {
          label:
            "ccusage – wertet lokale Logs von Claude Code, Codex, Copilot, OpenCode und " +
            "Gemini CLI aus (Token und Kosten je Tag, Session, Projekt)",
          url: "https://github.com/ccusage/ccusage",
          summary: "CLI, wertet lokale Logs mehrerer Coding-Harnesses aus (Token und Kosten je Tag, Session, Projekt).",
        },
        {
          label:
            "pi-usage-dashboard (@po.dev/pi-usage-dashboard) – lokales Token- und " +
            "Kosten-Dashboard für pi-Sessions",
          url: "https://www.npmjs.com/package/@po.dev/pi-usage-dashboard",
          summary: "Lokales Token- und Kosten-Dashboard für pi-Sessions.",
        },
        { group: "Standards, Gateways & Anbieter-Dashboards" },
        {
          label: "OpenTelemetry GenAI Semantic Conventions – Standard-Attribute für Token-Nutzung (gen_ai.usage.*)",
          url: "https://opentelemetry.io/docs/specs/semconv/gen-ai/",
          summary: "Standard-Attribute für Token-Nutzung (gen_ai.usage.*) in LLM-Apps.",
        },
        {
          label: "Langfuse – Open-Source-LLM-Observability mit Token- und Kostenauswertung",
          url: "https://langfuse.com/docs",
          summary: "Open-Source-LLM-Observability mit Token- und Kostenauswertung.",
        },
        {
          label: "LiteLLM – Proxy mit Usage-/Spend-Tracking über viele Anbieter hinweg",
          url: "https://docs.litellm.ai/docs/proxy/cost_tracking",
          summary: "Proxy mit Usage-/Spend-Tracking über viele Anbieter.",
        },
        {
          label: "OpenLLMetry (Traceloop) – OpenTelemetry-Instrumentierung für LLM-Apps",
          url: "https://github.com/traceloop/openllmetry",
          summary: "OpenTelemetry-Instrumentierung für LLM-Apps.",
        },
        {
          label: "Helicone – Logging und Auswertung von LLM-Anfragen",
          url: "https://docs.helicone.ai/",
          summary: "Logging und Auswertung von LLM-Anfragen.",
        },
        {
          label: "GitHub Copilot Metrics API – aggregierte Nutzungsdaten für Copilot",
          url: "https://docs.github.com/en/rest/copilot/copilot-metrics",
          summary: "Aggregierte Nutzungsdaten für GitHub Copilot.",
        },
        {
          label: "OpenAI Usage Dashboard – Token-Verbrauch je Projekt und Zeitraum",
          url: "https://platform.openai.com/usage",
          summary: "Token-Verbrauch je Projekt und Zeitraum.",
        },
        {
          label: "Anthropic Console – Usage- und Cost-Reporting",
          url: "https://console.anthropic.com/",
          summary: "Usage- und Cost-Reporting von Anthropic.",
        },
      ],
    },
    bezug: {
      title: "Bezugswert – Energieverbrauch",
      intro:
        "Der Bezugswert ist der Stromverbrauch pro 1 Mio. Input-Token im Prefill " +
        "(ohne Cache-Effekte) der gewählten Modellklasse bzw. des gewählten Modells. " +
        "Aus ihm leitet die App über Faktoren die drei Token-Typen ab (Input (ungecacht) " +
        "1,0–2,5 · Cached Input 0,05–0,25 · Output 2–5). Der Wert lässt sich jederzeit " +
        "überschreiben – dann rechnet die App mit Ihrer eigenen Annahme.",
      sources: [
        {
          label: "Luccioni, Jernite & Strubell (2024): Power Hungry Processing – Energie pro Inferenz-Aufgabe nach Modellklasse",
          url: "https://arxiv.org/abs/2311.16863",
          summary: "Eine der ersten empirischen Studien zur Energie von LLM-Inferenz – misst Energie und Emissionen pro Inferenz-Aufgabe für verschiedene Modellgrößen.",
          numbers: "Basis der kWh/Mio.-Token-Klassenwerte – Luccioni et al. (2024), Abschnitt 4.1 & Tabelle 2, S. 5–6.",
        },
        {
          label: "Jegham et al. (2025): How Hungry is AI? – Prompt-Level-Benchmark (Querprüfung: GPT-4o ≈ 0,42 Wh pro Kurzanfrage; Infrastruktur-Effekte bei DeepSeek)",
          url: "https://arxiv.org/abs/2505.09598",
          summary: "Infrastruktur-bewusster Prompt-Level-Benchmark von 30 LLMs: Energie, Wasser und CO₂ pro Anfrage (drei Promptgrößen).",
          numbers: "GPT-4o ≈ 0,42 Wh pro Kurzanfrage – Tabelle 4, S. 8; Abgleich mit Sam Altmans 0,34 Wh – Abschnitt 5.3, S. 10; DeepSeek-R1/V3 auf eigenen Servern ≈ 70 % intensiver als auf Azure – Abschnitt 5.1, S. 9.",
        },
        {
          label: "Simon P. Couch (2026): Electricity use of AI coding agents – Querprüfung Coding-Agenten (Claude-Code-Session ≈ 41 Wh, Tag ≈ 1.300 Wh)",
          url: "https://simonpcouch.com/blog/2026-01-20-cc-impact/",
          summary: "Rechnet die Energie von Claude-Code-Sessions auf Token-Basis hoch (aus Epoch-AI- und Anthropic-Preisdaten).",
          numbers: "≈ 0,39 kWh/Mio. Input · ≈ 1,95 kWh/Mio. Output · ≈ 0,039 kWh/Mio. Cached Input · ≈ 0,49 kWh/Mio. Cache-Write – Abschnitt „Estimating electricity per token“; Session ≈ 41 Wh, Tag ≈ 1.300 Wh – Abschnitt „My Claude Code data“.",
        },
        {
          label: "Zeke Hausfather (2026): The real energy use of agentic AI – Messung von Claude Code (≈ 600× Median-Query; 96 % Cache-Reads)",
          url: "https://www.theclimatebrink.com/p/the-real-energy-use-of-agentic-ai",
          summary: "Misst 8 Wochen eigene Claude-Code-Nutzung (3,2 Mrd. Token) und rechnet die Energie mit drei Methoden nach.",
          numbers: "≈ 600× eine Median-Chat-Anfrage; 96 % Cache-Reads; Session ≈ 0,6 kWh · Tag ≈ 3,0 kWh · Jahr ≈ 1,1 MWh ≈ 370 kg CO₂e – Abschnitte „Agents use about 600x more energy…“, „Measuring my own footprint“, „What a year of this looks like“.",
        },
        {
          label: "Kaplan et al. (2020): Scaling Laws for Neural Language Models – Rechenaufwand ≈ 2 × Parameter pro Token",
          url: "https://arxiv.org/abs/2001.08361",
          summary: "Begründet die Scaling Laws für Sprachmodelle.",
          numbers: "FLOPs ≈ 2 × Parameterzahl pro Token – Kaplan et al. (2020), Abschnitt 2.1, Gl. 2.2 & Tabelle 1, S. 6.",
        },
        {
          label: "Energy Considerations of LLM Inference (2025) – Prefill- und Decode-Energie",
          url: "https://arxiv.org/abs/2504.17674",
          summary: "Untersucht die Energie von Prefill und Decode in der LLM-Inferenz.",
          numbers: "Decode energieintensiver als Prefill (Abschnitt 3.1, S. 4); FLOPs-Schätzungen unterschätzen die reale Energie (Abstract, S. 1, und Abschnitt 4.2, S. 7) – arXiv:2504.17674.",
        },
      ],
    },
    pue: {
      title: "Rechenzentrums-Overhead (PUE) – Startwert",
      intro:
        "PUE (Power Usage Effectiveness) = Verhältnis von Gesamtenergie zu IT-Energie. " +
        "Der Startwert 1,2 entspricht modernen Hyperscaler-Rechenzentren (≈ 1,1–1,2). " +
        "Der weltweite Durchschnitt aller Rechenzentren liegt nach Uptime Institute " +
        "bei ≈ 1,5–1,6 – ältere oder kleinere Standorte liegen also deutlich höher " +
        "(deshalb Regler bis 2,0). 1,0 = keine Verluste.",
      sources: [
        {
          label: "Google: Data centers – Efficiency (PUE ≈ 1,1)",
          url: "https://www.google.com/about/datacenters/efficiency/",
          summary: "Angaben zur Effizienz der Google-Rechenzentren.",
          numbers: "PUE ≈ 1,1 – untere Grenze des PUE-Reglers (hyperscaler-typisch).",
        },
        {
          label: "Uptime Institute: Global Data Center Survey – durchschnittlicher PUE ≈ 1,5–1,6",
          url: "https://uptimeinstitute.com/resources/research-and-reports/uptime-institute-global-data-center-survey-results",
          summary: "Jährliche Umfrage zur Effizienz von Rechenzentren weltweit.",
          numbers: "Durchschnittlicher PUE ≈ 1,5–1,6 – Begründung für die obere Grenze des Reglers (2,0).",
        },
        {
          label: "IEA: Data Centres and Data Transmission Networks – Energiebedarf und Effizienz",
          url: "https://www.iea.org/energy-system/buildings/data-centres-and-data-transmission-networks",
          summary: "Überblick zu Energiebedarf und Effizienz von Rechenzentren.",
          numbers: "Einordnung des PUE-Standardwerts 1,2 (typisch für moderne Cloud-Anbieter).",
        },
      ],
    },
    infraShare: {
      title: "Anteil Training & Hardware – Startwert",
      intro:
        "Der Startwert 30 % ist die Summe zweier Größenordnungen: Training " +
        "(amortisiert je Inferenz-Token) ≈ 10–15 % und Hardware-Herstellung & " +
        "Netzwerk („embodied“) ≈ 15 %. Beides sind Schätzungen, keine Messungen – " +
        "bei großen Modellen mit hohem Trainingsaufwand und geringer Nutzung kann " +
        "der Anteil deutlich höher liegen, bei stark ausgelasteten Modellen " +
        "niedriger. 0 % = nur Inferenz.",
      sources: [
        {
          label: "Patterson et al. (2022): The Carbon Footprint of Machine Learning Training Will Plateau, Then Shrink – Training als kleiner Anteil bei häufig genutzten Modellen",
          url: "https://arxiv.org/abs/2104.10350",
          summary: "Analysiert den CO₂-Fußabdruck des ML-Trainings und dessen Anteil am Lebenszyklus.",
          numbers: "Training ≈ 10–15 % – Patterson et al. (2022), Abschnitt 2, S. 2 (Split 10 % Training / 90 % Serving; NVIDIA: 80–90 % Inferenz).",
        },
        {
          label: "Luccioni, Jernite & Strubell (2024): Power Hungry Processing – Inferenz dominiert den Betrieb",
          url: "https://arxiv.org/abs/2311.16863",
          summary: "Empirische Studie zur Energie von LLM-Inferenz.",
          numbers: "Inferenz dominiert den Betrieb – Luccioni et al. (2024), Abschnitt 1 (Introduction), S. 2.",
        },
        {
          label: "Gupta et al. (2021): Chasing Carbon – embodied Carbon kann 20–50 % der Gesamtemissionen ausmachen",
          url: "https://arxiv.org/abs/2011.02839",
          summary: "Untersucht den CO₂-Fußabdruck von Computing inkl. Hardware-Herstellung (embodied Carbon).",
          numbers: "Embodied Carbon – Gupta et al. (2021), Einleitung (Beitrag 1), S. 2: Hardware-Herstellung stieg von 49 % (iPhone 3GS) auf 86 % (iPhone 11) des Lebenszyklus-Carbons; die App setzt hier konservativ ≈ 15 % an.",
        },
      ],
    },
    grid: {
      title: "Strommix – Netzintensität",
      intro:
        "Angegeben ist die durchschnittliche Jahres-Kohlenstoffintensität des " +
        "Stromnetzes der Region in g CO₂e pro kWh. Sie schwankt stündlich und " +
        "saisonal; Stundenwerte können deutlich über oder unter dem Jahresmittel liegen. " +
        "„Grüner Strom“ steht für einen Ökostrom-Vertrag mit ≈ 20 g CO₂e/kWh – das sind " +
        "die verbleibenden Lebenszyklus-Emissionen der Erzeugungsanlagen (Bau, Wartung), " +
        "nicht null.",
      sources: [
        {
          label: "Ember: Yearly Electricity Data – Kohlenstoffintensität der Stromnetze nach Land",
          url: "https://ember-energy.org/data/yearly-electricity-data/",
          summary: "Jährliche Daten zur Stromerzeugung und Kohlenstoffintensität nach Land.",
          numbers: "Kohlenstoffintensität der Stromnetze nach Land – Basis der Regionswerte (z. B. Deutschland ≈ 380, China ≈ 580 g CO₂e/kWh).",
        },
        {
          label: "IEA: Electricity data & statistics – Stromerzeugung und Emissionsfaktoren",
          url: "https://www.iea.org/data-and-statistics",
          summary: "Statistiken zu Stromerzeugung und Emissionsfaktoren.",
          numbers: "Emissionsfaktoren der Regionen.",
        },
        {
          label: "Umweltbundesamt: CO₂-Rechner – Strommix Deutschland",
          url: "https://uba.co2-rechner.de/",
          summary: "CO₂-Rechner des Umweltbundesamts.",
          numbers: "Strommix Deutschland ≈ 380 g CO₂e/kWh.",
        },
        {
          label: "Our World in Data: Carbon intensity of electricity (Auswertung auf Basis Ember-Daten)",
          url: "https://ourworldindata.org/grapher/carbon-intensity-electricity",
          summary: "Aufbereitung der Ember-Daten als interaktives Diagramm.",
          numbers: "Carbon intensity of electricity (Auswertung auf Basis der Ember-Daten).",
        },
      ],
    },
  };

  // Netzintensität für das Szenario „Grüner Strom“ (Ökostrom ≈ Norwegen)
  const GREENEST_CI = 20;

  // Kleinstes vordefiniertes Modell (für das Szenario „Kleineres Modell“)
  const SMALL_MODEL_KWH = 0.15;

  const fmt = new Intl.NumberFormat("de-DE");
  const fmt1 = new Intl.NumberFormat("de-DE", { maximumFractionDigits: 1 });
  const fmt2 = new Intl.NumberFormat("de-DE", { maximumFractionDigits: 2 });

  const formatNum = (n) => fmt.format(Math.round(n));
  const format1 = (n) => fmt1.format(n);
  const format2 = (n) => fmt2.format(n);

  // Ab 1 Mio. kWh in Megawattstunden ausgeben
  function formatEnergyRange(minKwh, maxKwh) {
    if (maxKwh >= 1000000) {
      return format1(minKwh / 1000) + " – " + format1(maxKwh / 1000) + " MWh/Jahr";
    }
    return formatNum(minKwh) + " – " + formatNum(maxKwh) + " kWh/Jahr";
  }

  /* ------------------------------------------------------------------
   * Werte auslesen
   * ------------------------------------------------------------------ */
  function num(id) {
    const v = parseFloat($(id).value);
    return Number.isFinite(v) ? v : 0;
  }

  // Wert der gewählten Modellklasse bzw. des konkreten Modells (null bei „Benutzerdefiniert“)
  function classKwh() {
    if (el.model.value === "custom") return null;
    const v = parseFloat(el.model.value);
    return Number.isFinite(v) && v > 0 ? v : null;
  }

  // Das Eingabefeld ist die Quelle der Wahrheit – so ist immer sichtbar,
  // mit welcher Verbrauchsannahme gerechnet wird.
  function getModelKwh() {
    const v = num("custom-kwh");
    if (v > 0) return v;
    const cls = classKwh();
    return cls || 4.5;
  }

  function getCI() {
    return parseFloat(el.region.value);
  }

  // Netzintensität für Training & Hardware (eigener Standort/Lieferkette)
  function getTrainHwCI() {
    const v = parseFloat(el.regionTrain.value);
    return Number.isFinite(v) ? v : 475;
  }

  const roundKwh = (v) => String(Math.round(v * 10000) / 10000);

  // Startwerte der Stromverbrauchsgrenzen aus der Modellklasse ableiten
  function applyModelBounds(refKwh) {
    TOKEN_KWH_BOUNDS.forEach((b) => {
      $(b.minId).value = roundKwh(refKwh * b.factorMin);
      $(b.maxId).value = roundKwh(refKwh * b.factorMax);
    });
  }

  // Gelesene Grenze; leeres Feld → Faktor-Fallback aus der Modellklasse
  function readBound(id, fallback) {
    const raw = $(id).value.trim();
    if (raw === "") return fallback;
    const v = parseFloat(raw);
    if (!Number.isFinite(v)) return fallback;
    return Math.max(0, v);
  }

  function readEnergyBounds(refKwh) {
    const energy = {};
    TOKEN_KWH_BOUNDS.forEach((b) => {
      const lo = readBound(b.minId, refKwh * b.factorMin);
      const hi = readBound(b.maxId, refKwh * b.factorMax);
      energy[b.energyKey] = { min: Math.min(lo, hi), max: Math.max(lo, hi) };
    });
    return energy;
  }

  function scaleEnergy(energy, factor) {
    const out = {};
    Object.keys(energy).forEach((k) => {
      out[k] = { min: energy[k].min * factor, max: energy[k].max * factor };
    });
    return out;
  }

  function selectedOffsetMethod() {
    const checked = document.querySelector('input[name="offset-method"]:checked');
    const key = checked ? checked.value : DEFAULT_OFFSET_KEY;
    return OFFSET_METHODS.find((m) => m.key === key) || OFFSET_METHODS[0];
  }

  // Preisgrenzen einer Kompensationsvariante (spec/kompensation.md):
  // Festpreis → min = max, Marktpreis (Biochar) → 100–200 €/t
  function offsetPriceBand(method) {
    const min = Number.isFinite(method.priceMin) ? method.priceMin : method.price;
    const max = Number.isFinite(method.priceMax) ? method.priceMax : method.price;
    return { min, max, mid: method.price };
  }

  function formatPriceBand(method) {
    const band = offsetPriceBand(method);
    if (band.max === band.min) return format2(band.min) + " €/t";
    return (
      format2(band.min) +
      " – " +
      format2(band.max) +
      " €/t (Mitte ≈ " +
      format2(band.mid) +
      " €/t)"
    );
  }

  function formatEuroRange(minEuro, maxEuro) {
    return formatNum(minEuro) + " – " + formatNum(maxEuro) + " €";
  }

  // Kompakte Variante für die Auswahlliste
  function formatPriceBandCompact(method) {
    const band = offsetPriceBand(method);
    if (band.max === band.min) return format2(band.min) + " €/t";
    return formatNum(band.min) + " – " + formatNum(band.max) + " €/t";
  }

  function providerLinks(providers) {
    return providers
      .map(
        (p) =>
          '<a href="' +
          p.url +
          '" target="_blank" rel="noopener noreferrer">' +
          p.label +
          "</a>",
      )
      .join(" · ");
  }

  function renderOffsetOptions() {
    const activeKey = selectedOffsetMethod().key;
    el.offsetOptions.innerHTML = OFFSET_METHODS.map((m) => {
      const checked = m.key === activeKey ? " checked" : "";
      return (
        '<div class="offset-option">' +
        '<label class="offset-option-main">' +
        '<input type="radio" name="offset-method" value="' + m.key + '"' + checked + ' />' +
        '<span class="offset-option-body">' +
        '<span class="offset-option-title">' + m.name + "</span>" +
        '<span class="offset-option-desc">' + m.note + "</span>" +
        "</span>" +
        '<span class="offset-option-price">' + formatPriceBandCompact(m) + "</span>" +
        "</label>" +
        '<span class="offset-option-provider">Anbieter: ' + providerLinks(m.providers) + "</span>" +
        "</div>"
      );
    }).join("");
  }

  function modelPriceSet() {
    if (el.model.value !== "custom") {
      return MODEL_TOKEN_PRICES[el.model.value] || MODEL_TOKEN_PRICES["4.5"];
    }
    // Benutzerdefiniert: Preisannahmen der nächstgelegenen Modellklasse
    const ref = getModelKwh();
    const nearest = Object.keys(MODEL_TOKEN_PRICES).reduce((a, b) =>
      Math.abs(parseFloat(b) - ref) < Math.abs(parseFloat(a) - ref) ? b : a,
    );
    return MODEL_TOKEN_PRICES[nearest];
  }

  // Token-Mengen aus dem Kostenbudget ableiten (Verhältnis 2 : 30 : 1)
  function applyTokenCost() {
    if (!hasPeriod()) return;
    const budget = num("token-cost");
    if (!(budget > 0)) return;

    const p = modelPriceSet();
    const mix = DEFAULT_TOKEN_MIX;
    const mixTotal = mix.in + mix.inCache + mix.out;
    const costPerMio =
      (mix.in * p.in + mix.inCache * p.inCache + mix.out * p.out) /
      mixTotal;
    if (!(costPerMio > 0)) return;

    // Budget gilt für den im Popup gewählten Zeitraum, die Token-Felder für
    // den Zeitraum im Hauptfenster → entsprechend umrechnen.
    const costDays = daysForPeriod(el.costPeriod.value);
    const mainDays = periodDays();
    const tokensTotal = (budget / costPerMio) * (mainDays / costDays);
    // Token-Anzahlen mit zwei Nachkommastellen
    const share = (v) =>
      String(Math.max(0, Math.round(tokensTotal * (v / mixTotal) * 100) / 100));

    el.tokens.value = share(mix.in);
    el.tokensInCache.value = share(mix.inCache);
    el.tokensOut.value = share(mix.out);
  }

  function readState() {
    const kwhRef = getModelKwh();
    // Eingaben gelten für den gewählten Zeitraum → auf einen Tag umrechnen
    const days = periodDays();
    return {
      tokensMio: tokenAmount("tokens") / days,
      tokensInCacheMio: tokenAmount("tokens-cache") / days,
      tokensOutMio: tokenAmount("tokens-out") / days,
      // Eingaben unverändert (pro gewähltem Zeitraum) für die Tabellendarstellung
      tokensPeriod: {
        in: tokenAmount("tokens"),
        inCache: tokenAmount("tokens-cache"),
        out: tokenAmount("tokens-out"),
      },
      daysPerPeriod: days,
      workdays: Math.max(1, num("workdays")),
      kwhRef: kwhRef,
      energy: readEnergyBounds(kwhRef),
      ci: getCI(),
      pue: Math.max(1, num("pue-range")),
      ciTrainHw: getTrainHwCI(),
      infraShare: Math.max(0, Math.min(1, num("infra-share"))),
    };
  }

  /* ------------------------------------------------------------------
   * Kernberechnung
   * ------------------------------------------------------------------ */
  function computeEmissions(s) {
    const tokensInput = s.tokensMio + s.tokensInCacheMio;
    const tokensOutput = s.tokensOutMio;
    const tokensPerDayMio = tokensInput + tokensOutput;
    const tokensPerYearMio = tokensPerDayMio * s.workdays;

    const pairs = [
      [s.tokensMio, s.energy.in],
      [s.tokensInCacheMio, s.energy.inCache],
      [s.tokensOutMio, s.energy.out],
    ];

    // Basisenergie der Inferenz (nur PUE, ohne Trainings-/Hardwareanteil)
    let baseMin = 0;
    let baseMax = 0;
    for (const [tokensMio, band] of pairs) {
      baseMin += tokensMio * band.min;
      baseMax += tokensMio * band.max;
    }
    baseMin *= s.workdays * s.pue;
    baseMax *= s.workdays * s.pue;

    const infraShare = s.infraShare;
    const energyMin = baseMin * (1 + infraShare);
    const energyMax = baseMax * (1 + infraShare);

    // Emissionen: Inferenz mit CI_Inferenz, Training & Hardware mit CI_Training&Hardware
    const kgMin = (baseMin * s.ci + baseMin * infraShare * s.ciTrainHw) / 1000;
    const kgMax = (baseMax * s.ci + baseMax * infraShare * s.ciTrainHw) / 1000;

    return {
      tokensPerYearMio,
      energyKwh: (energyMin + energyMax) / 2,
      energyKwhMin: energyMin,
      energyKwhMax: energyMax,
      kgMin,
      kgMax,
      kgPerYear: (kgMin + kgMax) / 2,
    };
  }

  /* ------------------------------------------------------------------
   * Kompakte Rechenzeile je Token-Typ: Tokens × Verbrauch = kWh/Tag
   * ------------------------------------------------------------------ */
  function renderTokenCalcs(s) {
    const lbl = periodLabel();
    const rows = [
      { out: "calc-in", tokens: s.tokensPeriod.in, band: s.energy.in },
      { out: "calc-in-cache", tokens: s.tokensPeriod.inCache, band: s.energy.inCache },
      { out: "calc-out", tokens: s.tokensPeriod.out, band: s.energy.out },
    ];

    // Ohne Zeitraum keine Rechenzeilen – nur Platzhalter
    if (!hasPeriod()) {
      $("head-consumption").textContent = "Token-Verbrauch";
      $("head-amount").textContent = "Anzahl";
      rows.forEach((r) => {
        $(r.out).textContent = "–";
      });
      $("calc-sum").textContent = "–";
      $("calc-year").textContent = "–";
      return;
    }

    $("head-consumption").textContent = "Token-Verbrauch pro " + lbl;
    $("head-amount").textContent = "Anzahl pro " + lbl;
    // Kleine Werte mit einer Nachkommastelle, damit nichts auf 0 gerundet wird
    const nf = (v) => (v > 0 && v < 10 ? format1(v) : formatNum(v));

    rows.forEach((r) => {
      // Kompakt in einer Zeile: die Rechnung steht schon in der Zeile darüber
      $(r.out).textContent =
        nf(r.tokens * r.band.min) + "–" + nf(r.tokens * r.band.max) + " kWh/" + lbl;
    });

    // Summe über alle Token-Typen
    let sumMin = 0;
    let sumMax = 0;
    rows.forEach((r) => {
      sumMin += r.tokens * r.band.min;
      sumMax += r.tokens * r.band.max;
    });
    $("calc-sum").textContent = nf(sumMin) + "–" + nf(sumMax) + " kWh/" + lbl;

    // Summe pro Zeitraum × Perioden pro Jahr = Jahresverbrauch (vor PUE und Zuschlag)
    const periodsPerYear = s.workdays / s.daysPerPeriod;
    const yearMin = sumMin * periodsPerYear;
    const yearMax = sumMax * periodsPerYear;

    if (s.daysPerPeriod === s.workdays) {
      // Zeitraum ist das Jahr – keine Umrechnung nötig
      $("calc-year").textContent = "= " + formatEnergyRange(yearMin, yearMax);
    } else {
      const unitLabel =
        { 1: "Tage", 5: "Wochen", 21: "Monate" }[s.daysPerPeriod] || "Perioden";
      // Ganze Zahlen ohne, krumme mit einer Nachkommastelle
      const periodsText =
        Math.abs(periodsPerYear - Math.round(periodsPerYear)) < 1e-9
          ? formatNum(periodsPerYear)
          : format1(periodsPerYear);
      $("calc-year").textContent =
        "× " + periodsText + " " + unitLabel + "/Jahr = " + formatEnergyRange(yearMin, yearMax);
    }
  }

  /* ------------------------------------------------------------------
   * Rendering
   * ------------------------------------------------------------------ */
  function render() {
    const s = readState();
    const { energyKwhMin, energyKwhMax, kgPerYear, kgMin, kgMax } = computeEmissions(s);
    const tons = kgPerYear / 1000;

    // Ergebnis-Held: Durchschnitt mit „Ø“ vor der Zahl
    $("res-year").textContent = format2(tons);

    // Grenzen von Stromverbrauch und Emissionen (Jahreswerte)
    const energyRange = formatEnergyRange(energyKwhMin, energyKwhMax);
    $("res-energy-row").textContent = energyRange;
    $("infra-energy-row").textContent = energyRange;
    $("res-emission-row").textContent =
      format2(kgMin / 1000) + " – " + format2(kgMax / 1000);

    // Pro Arbeitstag / Monat: Durchschnitt („Ø“) und Spanne
    const perDay = (kg) => (s.workdays > 0 ? kg / s.workdays : 0);
    const dayKg = perDay(kgPerYear);
    const dayMin = perDay(kgMin);
    const dayMax = perDay(kgMax);
    const monthKg = dayKg * PERIOD_DAYS.month;
    const monthMin = dayMin * PERIOD_DAYS.month;
    const monthMax = dayMax * PERIOD_DAYS.month;

    $("res-day").textContent = "Ø " + format1(dayKg) + " kg";
    $("res-day-range").textContent = format1(dayMin) + " – " + format1(dayMax) + " kg";
    $("res-month").textContent = "Ø " + format1(monthKg) + " kg";
    $("res-month-range").textContent = format1(monthMin) + " – " + format1(monthMax) + " kg";

    // Vergleichswerte
    $("eq-car").textContent = formatNum(kgPerYear / EQUIV.carKm);
    $("eq-flight").textContent = formatNum(kgPerYear / EQUIV.flightKm);
    $("eq-laptops").textContent = formatNum(kgPerYear / EQUIV.laptop);
    $("eq-phones").textContent = formatNum(kgPerYear / EQUIV.phoneCharge);
    $("eq-burgers").textContent = formatNum(kgPerYear / EQUIV.burger);
    $("eq-stream").textContent = formatNum(kgPerYear / EQUIV.streamHour);

    // Kompensation – Kosten als Bereich aus Emissions- und Preisunsicherheit
    const method = selectedOffsetMethod();
    const priceBand = offsetPriceBand(method);
    const tonsMin = kgMin / 1000;
    const tonsMax = kgMax / 1000;
    const costMin = tonsMin * priceBand.min;
    const costMax = tonsMax * priceBand.max;
    $("offset-method-label").textContent = method.name;
    $("offset-provider-label").innerHTML = "Anbieter: " + providerLinks(method.providers);
    $("offset-method-note").textContent = method.note;
    $("offset-price-label").textContent = formatPriceBand(method);
    $("res-offset").textContent = format1(tons * priceBand.mid) + " €";
    $("res-offset-row").textContent =
      "Bereich: " +
      formatEuroRange(costMin, costMax) +
      " / Jahr – aus der Unsicherheit von Emissionsmenge (" +
      format2(tonsMin) +
      " – " +
      format2(tonsMax) +
      " t) und Preis.";

    renderTokenCalcs(s);
    renderScenarios(s, kgPerYear);
    lastPeriodDays = hasPeriod() ? periodDays() : null;
  }

  /* ------------------------------------------------------------------
   * Reduktionshebel
   * ------------------------------------------------------------------ */
  function renderScenarios(s, baseKg) {
    const base = baseKg / 1000; // Tonnen

    const green = computeEmissions({ ...s, ci: GREENEST_CI }).kgPerYear / 1000;
    const smallModelEnergy = scaleEnergy(s.energy, SMALL_MODEL_KWH / (s.kwhRef || SMALL_MODEL_KWH));
    const small = computeEmissions({ ...s, energy: smallModelEnergy }).kgPerYear / 1000;
    const combined =
      computeEmissions({
        ...s,
        ci: GREENEST_CI,
        energy: smallModelEnergy,
      }).kgPerYear / 1000;

    const rows = [
      { name: "Ist-Zustand", value: base, reduction: false },
      { name: "Grüner Strom (≈ 20 g/kWh)", value: green, reduction: true },
      { name: "Kleineres Modell", value: small, reduction: true },
      { name: "Kombiniert", value: combined, reduction: true },
    ];

    const max = Math.max(...rows.map((r) => r.value), 1e-6);

    $("scenario-chart").innerHTML = rows
      .map((r) => {
        const pct = max > 0 ? (r.value / max) * 100 : 0;
        const cls = r.reduction ? "is-reduction" : "";
        return (
          '<div class="scenario-row">' +
          '<span class="scenario-name">' + r.name + "</span>" +
          '<div class="scenario-bar"><div class="scenario-fill ' + cls + '" style="width:' + pct.toFixed(1) + '%"></div></div>' +
          '<span class="scenario-value">' + format2(r.value) + " t</span>" +
          "</div>"
        );
      })
      .join("");

    const savingPct = base > 0 ? ((base - combined) / base) * 100 : 0;
    $("scenario-summary").innerHTML =
      base > 0
        ? "Mit beiden Hebeln sinkt der Fußabdruck um <strong>" +
          format1(savingPct) +
          " %</strong>."
        : "Bitte Eingaben prüfen – aktuell ergibt sich kein Ausstoß.";
  }

  /* ------------------------------------------------------------------
   * Interaktion
   * ------------------------------------------------------------------ */
  function syncRangeOutput(range, output, formatter) {
    output.textContent = formatter(parseFloat(range.value));
  }

  /* ------------------------------------------------------------------
   * Gesamtverzeichnis „Alle Referenzen“
   * Wird zur Laufzeit aus TOKEN_SOURCES erzeugt – neue Quellen/Keys
   * erscheinen automatisch, nichts ist separat zu pflegen.
   * ------------------------------------------------------------------ */
  const REFERENCES_ORDER = [
    "bezug",
    "in",
    "inCache",
    "out",
    "pue",
    "infraShare",
    "grid",
    "messung",
  ];

  // Rendert einen Quellen-Eintrag als <li>. Einträge mit `summary` werden
  // aufklappbar (Accordion): Zusammenfassung + übernommene Zahlen.
  function renderSourceItem(src) {
    if (src.group) {
      return '<li class="src-group">' + src.group + "</li>";
    }
    const link =
      '<a href="' +
      src.url +
      '" target="_blank" rel="noopener noreferrer">' +
      src.label +
      "</a>";
    if (!src.summary) {
      return "<li>" + link + "</li>";
    }
    const numbers = src.numbers
      ? '<p class="src-item-tag">Übernommene Zahlen</p><p>' + src.numbers + "</p>"
      : "";
    return (
      '<li class="src-item">' +
      '<div class="src-item-head">' +
      '<button type="button" class="src-toggle" aria-expanded="false" aria-label="Details zu dieser Quelle ein-/ausklappen">▸</button>' +
      link +
      "</div>" +
      '<div class="src-item-body" hidden>' +
      '<p class="src-item-tag">Zusammenfassung</p><p>' +
      src.summary +
      "</p>" +
      numbers +
      "</div>" +
      "</li>"
    );
  }

  // Accordion: maximal ein aufgeklappter Eintrag pro Liste.
  function setSourceItemOpen(item, open) {
    const toggle = item.querySelector(".src-toggle");
    const body = item.querySelector(".src-item-body");
    item.classList.toggle("open", open);
    if (toggle) toggle.setAttribute("aria-expanded", open ? "true" : "false");
    if (body) body.hidden = !open;
  }

  function handleSourceListClick(listEl, e) {
    const toggle = e.target.closest(".src-toggle");
    if (!toggle) return;
    const item = toggle.closest(".src-item");
    if (!item) return;
    const willOpen = toggle.getAttribute("aria-expanded") !== "true";
    listEl.querySelectorAll(".src-item.open").forEach((i) => setSourceItemOpen(i, false));
    if (willOpen) setSourceItemOpen(item, true);
  }

  // Kompensationsvarianten als eigene Gruppe (aus OFFSET_METHODS,
  // spec/kompensation.md) – bleibt automatisch aktuell.
  function compensationReferences() {
    return OFFSET_METHODS.map((m) => {
      const links = m.providers.map(renderSourceItem).join("");
      return '<li class="src-group">' + m.name + "</li>" + links;
    }).join("");
  }

  function openReferences() {
    const keys = REFERENCES_ORDER.concat(
      Object.keys(TOKEN_SOURCES).filter((k) => REFERENCES_ORDER.indexOf(k) === -1)
    );
    el.referencesList.innerHTML =
      keys
        .filter((k) => TOKEN_SOURCES[k] && Array.isArray(TOKEN_SOURCES[k].sources))
        .map((k) => {
          const data = TOKEN_SOURCES[k];
          const items = data.sources.map(renderSourceItem).join("");
          return '<li class="ref-group-title">' + data.title + "</li>" + items;
        })
        .join("") +
      '<li class="ref-group-title">Kompensation</li>' +
      compensationReferences();
    showDialog(el.referencesDialog);
  }

  /* ------------------------------------------------------------------
   * Quellen-Popup
   * ------------------------------------------------------------------ */
  function openSources(key) {
    const data = TOKEN_SOURCES[key];
    if (!data) return;

    el.srcTitle.textContent = data.title;
    // Fußnote nur bei den Verbrauchsannahmen (nicht bei Quellen-/Tool-Listen)
    el.srcNote.hidden = !data.factor;

    if (data.factor) {
      const kwhRef = getModelKwh();
      const selectedOption = el.model.options[el.model.selectedIndex];
      const modelLabel =
        (selectedOption && selectedOption.textContent
          ? selectedOption.textContent.split("–")[0].trim()
          : "") || "Modell";
      el.srcRef.textContent =
        "Bezugswert: " +
        format2(kwhRef) +
        " kWh pro 1 Mio. Token (Modell „" +
        modelLabel +
        "“ = Stromverbrauch eines Input-Tokens im Prefill)";
      el.srcRef.hidden = false;
      el.srcFactor.textContent = data.factor;
      el.srcFactor.hidden = false;
    } else {
      el.srcRef.hidden = true;
      el.srcFactor.textContent = data.intro || "";
      el.srcFactor.hidden = !data.intro;
    }
    el.srcList.innerHTML = data.sources.map(renderSourceItem).join("");

    if (typeof el.srcDialog.showModal === "function") {
      el.srcDialog.showModal();
    } else {
      el.srcDialog.setAttribute("open", "");
    }
  }

  /* ------------------------------------------------------------------
   * Popup „Token aus API-Kosten berechnen“
   * ------------------------------------------------------------------ */
  function openCostDialog() {
    render();
    if (typeof el.costDialog.showModal === "function") {
      el.costDialog.showModal();
    } else {
      el.costDialog.setAttribute("open", "");
    }
    el.tokenCost.focus();
  }

  function closeCostDialog() {
    if (typeof el.costDialog.close === "function") {
      el.costDialog.close();
    } else {
      el.costDialog.removeAttribute("open");
    }
  }

  /* ------------------------------------------------------------------
   * Dialog-Helfer (auch für Browser ohne <dialog>-Unterstützung)
   * ------------------------------------------------------------------ */
  function showDialog(dialog, focusEl) {
    if (typeof dialog.showModal === "function") dialog.showModal();
    else dialog.setAttribute("open", "");
    if (focusEl) focusEl.focus();
  }

  function hideDialog(dialog) {
    if (typeof dialog.close === "function") dialog.close();
    else dialog.removeAttribute("open");
  }

  function bindSources() {
    document.querySelectorAll(".help-btn").forEach((btn) => {
      btn.addEventListener("click", () => openSources(btn.dataset.src));
    });

    el.srcClose.addEventListener("click", () => el.srcDialog.close());

    // Klick auf den Hintergrund schließt das Popup
    el.srcDialog.addEventListener("click", (e) => {
      if (e.target === el.srcDialog) el.srcDialog.close();
    });

    // Gesamtverzeichnis „Alle Referenzen“
    el.referencesOpen.addEventListener("click", openReferences);
    el.referencesClose.addEventListener("click", () => hideDialog(el.referencesDialog));
    el.referencesDialog.addEventListener("click", (e) => {
      if (e.target === el.referencesDialog) hideDialog(el.referencesDialog);
    });

    // Accordion der Quellen-Einträge (max. ein offener pro Liste)
    el.srcList.addEventListener("click", (e) => handleSourceListClick(el.srcList, e));
    el.referencesList.addEventListener("click", (e) => handleSourceListClick(el.referencesList, e));

    // Impressum & Datenschutz: im Popup, damit keine externen Verweise nötig sind
    [
      [el.imprintOpen, el.imprintDialog, el.imprintClose],
      [el.privacyOpen, el.privacyDialog, el.privacyClose],
    ].forEach(([openBtn, dialog, closeBtn]) => {
      if (!openBtn || !dialog) return;
      openBtn.addEventListener("click", () => showDialog(dialog));
      if (closeBtn) closeBtn.addEventListener("click", () => hideDialog(dialog));
      // Klick auf den Hintergrund schließt das Popup
      dialog.addEventListener("click", (e) => {
        if (e.target === dialog) hideDialog(dialog);
      });
    });
  }

  function bind() {
    ["tokens", "tokens-cache", "tokens-out", "workdays"].forEach((id) => {
      $(id).addEventListener("input", render);
    });

    TOKEN_KWH_BOUNDS.forEach((b) => {
      $(b.minId).addEventListener("input", render);
      $(b.maxId).addEventListener("input", render);
    });

    el.period.addEventListener("change", () => {
      syncPeriodLock();
      convertPeriodValues();
      render();
    });

    // Eingabe aktiviert nur den Button – gerechnet wird erst auf Klick
    el.tokenCost.addEventListener("input", () => {
      el.tokenCostApply.disabled = !hasPeriod() || !(num("token-cost") > 0);
    });

    el.tokenCostApply.addEventListener("click", () => {
      applyTokenCost();
      render();
      closeCostDialog();
    });

    el.costOpen.addEventListener("click", () => openCostDialog());
    el.costClose.addEventListener("click", () => closeCostDialog());
    // Klick auf den Hintergrund schließt das Popup
    el.costDialog.addEventListener("click", (e) => {
      if (e.target === el.costDialog) closeCostDialog();
    });

    el.model.addEventListener("change", () => {
      const cls = classKwh();
      if (cls !== null) el.customKwh.value = roundKwh(cls);
      applyModelBounds(getModelKwh());
      // Vorbelegung: Rechenzentrumsregion = Herstellerland des gewählten Modells
      // (nur konkrete Modelle tragen data-region; Modellklassen/Benutzerdefiniert nicht).
      const selected = el.model.options[el.model.selectedIndex];
      if (selected && selected.dataset.region) {
        el.region.value = selected.dataset.region;
      }
      // Token-Mengen bleiben unverändert: Ein Modellwechsel ändert nur den
      // Stromverbrauch pro Token, nicht die Nutzung (sonst würde ein kleineres
      // Modell bei gleichem Budget mehr Token und damit mehr Energie erzeugen).
      render();
    });
    el.customKwh.addEventListener("input", () => {
      // Abweichung vom Modellwert → Auswahl auf „Benutzerdefiniert“ stellen
      const cls = classKwh();
      if (cls !== null && Math.abs(num("custom-kwh") - cls) > 1e-9) {
        el.model.value = "custom";
      }
      applyModelBounds(getModelKwh());
      render();
    });

    el.region.addEventListener("change", render);

    el.pueRange.addEventListener("input", () => {
      syncRangeOutput(el.pueRange, el.pueValue, (v) => format1(v));
      render();
    });

    const pct = (v) => formatNum(v * 100) + " %";

    el.infraShare.addEventListener("input", () => {
      syncRangeOutput(el.infraShare, el.infraShareValue, pct);
      render();
    });

    el.regionTrain.addEventListener("change", render);

    el.offsetOptions.addEventListener("change", (e) => {
      if (e.target && e.target.name === "offset-method") render();
    });
  }

  function init() {
    applyModelBounds(getModelKwh());
    syncPeriodLock();
    syncRangeOutput(el.pueRange, el.pueValue, (v) => format1(v));
    syncRangeOutput(el.infraShare, el.infraShareValue, (v) => formatNum(v * 100) + " %");
    renderOffsetOptions();
    bind();
    bindSources();
    render();
  }

  document.addEventListener("DOMContentLoaded", init);
})();
