import { describe, it, expect } from "vitest";
import {
  ORG_KINDS,
  DEFAULT_ORG_KIND,
  isOrgKind,
  coerceOrgKind,
  ORG_KIND_LABELS,
  VOCABULARY,
  interpolateVocabulary,
  QUICK_START,
} from "./orgKind";

const DASH = /[–—]/;

describe("orgKind registry", () => {
  it("lists production first and defaults to it", () => {
    expect(ORG_KINDS[0]).toBe("production");
    expect(DEFAULT_ORG_KIND).toBe("production");
    expect(ORG_KINDS).toEqual(["production", "staffing", "sport"]);
  });

  it("isOrgKind / coerceOrgKind narrow safely", () => {
    expect(isOrgKind("staffing")).toBe(true);
    expect(isOrgKind("Staffing")).toBe(false);
    expect(isOrgKind(null)).toBe(false);
    expect(coerceOrgKind("staffing")).toBe("staffing");
    expect(isOrgKind("sport")).toBe(true);
    expect(coerceOrgKind("sport")).toBe("sport");
    expect(coerceOrgKind("circus")).toBe("production");
    expect(coerceOrgKind(undefined)).toBe("production");
  });

  it("every (kind, lang) vocabulary has the identical key set", () => {
    const ref = Object.keys(VOCABULARY.production.en).sort();
    expect(ref.length).toBeGreaterThan(0);
    for (const kind of ORG_KINDS) {
      for (const lang of ["en", "de"] as const) {
        expect(Object.keys(VOCABULARY[kind][lang]).sort()).toEqual(ref);
      }
    }
  });

  it("vocabulary and labels are copy-clean and non-empty", () => {
    for (const kind of ORG_KINDS) {
      for (const lang of ["en", "de"] as const) {
        for (const v of Object.values(VOCABULARY[kind][lang])) {
          expect(v.trim().length).toBeGreaterThan(0);
          expect(v).not.toMatch(DASH);
          expect(v).not.toContain("!");
        }
        expect(ORG_KIND_LABELS[kind][lang].title).not.toMatch(DASH);
        expect(ORG_KIND_LABELS[kind][lang].desc).not.toMatch(DASH);
      }
    }
  });

  it("capitalised forms are the capitalised singular/plural", () => {
    for (const kind of ORG_KINDS) {
      const v = VOCABULARY[kind].en;
      expect(v.Show.charAt(0)).toBe(v.Show.charAt(0).toUpperCase());
      expect(v.Shows.charAt(0)).toBe(v.Shows.charAt(0).toUpperCase());
      expect(v.show.charAt(0)).toBe(v.show.charAt(0).toLowerCase());
    }
  });
});

describe("vocabulary extensions", () => {
  it("carries the role label and the kind id", () => {
    expect(VOCABULARY.production.en.roleProducer).toBe("Production Team");
    expect(VOCABULARY.staffing.en.roleProducer).toBe("Booking team");
    expect(VOCABULARY.staffing.de.roleProducer).toBe("Buchungsteam");
    for (const kind of ORG_KINDS) for (const lang of ["en", "de"] as const) expect(VOCABULARY[kind][lang].kind).toBe(kind);
  });
});

describe("interpolateVocabulary", () => {
  const vocab = VOCABULARY.staffing.en;
  it("replaces known vocabulary variables, every occurrence", () => {
    expect(interpolateVocabulary("Add a {{artist}} to the {{cast}}. {{Artists}} first.", vocab))
      .toBe("Add a staff member to the team. People first.");
  });
  it("leaves runtime variables and unknown tokens alone", () => {
    expect(interpolateVocabulary("{{count}} {{shows}} for {{showTitle}}", vocab)).toBe("{{count}} projects for {{showTitle}}");
  });
  it("is the identity on text without variables", () => {
    expect(interpolateVocabulary("plain", vocab)).toBe("plain");
  });
});

describe("sport workspace type", () => {
  it("has the approved English vocabulary", () => {
    expect(VOCABULARY.sport.en).toEqual({
      show: "event", shows: "events", Show: "Event", Shows: "Events",
      showDate: "game", showDates: "games", ShowDate: "Game", ShowDates: "Games",
      artist: "contractor", artists: "contractors", Artist: "Contractor", Artists: "Contractors",
      production: "season", productions: "seasons", Production: "Season", Productions: "Seasons",
      cast: "roster", casts: "rosters", Cast: "Roster", Casts: "Rosters",
      understudy: "standby", understudies: "standbys", Understudy: "Standby", Understudies: "Standbys",
      skill: "role", skills: "roles", Skill: "Role", Skills: "Roles",
      hireOrder: "contract", hireOrders: "contracts", HireOrder: "Contract", HireOrders: "Contracts",
      roleProducer: "Game ops",
      runOfShow: "game day rundown", runsOfShow: "game day rundowns", RunOfShow: "Game day rundown", RunsOfShow: "Game day rundowns",
      kind: "sport",
    });
  });

  it("has the approved German vocabulary", () => {
    expect(VOCABULARY.sport.de).toEqual({
      show: "Event", shows: "Events", Show: "Event", Shows: "Events",
      showDate: "Spiel", showDates: "Spiele", ShowDate: "Spiel", ShowDates: "Spiele",
      artist: "Auftragnehmer", artists: "Auftragnehmer", Artist: "Auftragnehmer", Artists: "Auftragnehmer",
      production: "Saison", productions: "Saisons", Production: "Saison", Productions: "Saisons",
      cast: "Kader", casts: "Kader", Cast: "Kader", Casts: "Kader",
      understudy: "Ersatz", understudies: "Ersatzleute", Understudy: "Ersatz", Understudies: "Ersatzleute",
      skill: "Rolle", skills: "Rollen", Skill: "Rolle", Skills: "Rollen",
      hireOrder: "Vertrag", hireOrders: "Verträge", HireOrder: "Vertrag", HireOrders: "Verträge",
      roleProducer: "Spielleitungsteam",
      runOfShow: "Spieltag-Ablauf", runsOfShow: "Spieltag-Abläufe", RunOfShow: "Spieltag-Ablauf", RunsOfShow: "Spieltag-Abläufe",
      kind: "sport",
    });
  });

  it("keeps the run of show forms for production and staffing", () => {
    for (const kind of ["production", "staffing"] as const) {
      const en = VOCABULARY[kind].en;
      expect([en.runOfShow, en.runsOfShow, en.RunOfShow, en.RunsOfShow])
        .toEqual(["run of show", "runs of show", "Run of show", "Runs of show"]);
      const de = VOCABULARY[kind].de;
      expect([de.runOfShow, de.runsOfShow, de.RunOfShow, de.RunsOfShow])
        .toEqual(["Ablaufplan", "Ablaufpläne", "Ablaufplan", "Ablaufpläne"]);
    }
  });

  it("has picker labels", () => {
    expect(ORG_KIND_LABELS.sport.en).toEqual({ title: "Sports", desc: "Games, contractors, rosters and seasons." });
    expect(ORG_KIND_LABELS.sport.de).toEqual({ title: "Sport", desc: "Spiele, Auftragnehmer, Kader und Saisons." });
  });

  it("quick start equals production", () => {
    expect(QUICK_START.sport).toEqual(QUICK_START.production);
  });
});
