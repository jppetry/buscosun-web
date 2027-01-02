/**
 * fusionRelease.ts — the ONE register of the stands of buscosun Fusion (stage `fs`). Import-free on purpose: the engine
 * (`cubeSource.ts`), the producers (`scripts/road/road-forecast.mjs`, `scripts/point/build-point-fields.mjs`), the pages
 * and the verifiers read the same list, so a new stand is ONE entry here (plus the engine option it switches) and every
 * part of the platform follows by itself. Diagnosis and rules: `audit/fusion-release.md`.
 *
 * Naming rule (Jan 05.10.2026): one number everywhere — every part that computes the stage is named after the newest
 * stand; where an input of a stand is missing at a part (no measurement, no radar) the part says so in its own words.
 * A data product names the stand it was BUILT with (`engine.name` / `engine.version` in the file), never the stand of
 * the code that reads it. `verify:fusion-release` fails on a fixed number or a hand-copied option list outside this file.
 */

/**
 * buscosun Fusion 7 (E-AX-14, Jan 01.10.2026): the stage `fs` damps the wind anchor over the distance of the measurement with
 * e^(−(d / 10 km)²) (`FuseCubeOptions.anchorWindKm`). Measured against buscosun Fusion 6 on the archive 16.–30.09.2026 (405 810
 * rows, 14 issue days, 389 station points; `audit/fusion-ausbau.md` §6i): nowhere significantly worse, wind/gust 0–6 h without a
 * station +0,5/+0,6 %*, with a station byte-identical. Fusion 7 = Fusion 6 (tables of data-repo commit 1aaec969 unchanged) + this.
 */
export const FUSION7_ANCHOR_WIND_KM = 10;
/**
 * buscosun Fusion 8 (E-AX-17, Jan 02.10.2026 22:30 UTC: „sofort aktiv schalten … diesen Stand ab jetzt buscosun Fusion 8 nennen"): the stage `fs`
 * takes the radar member of an hour as the HOUR MEAN of the 5-min frames in (t − 60 min, t] (`FuseCubeOptions.nowcastHourMean`, V-AX-23),
 * read with ONE fetch per hour from the mirror product `m<lead>.png` (E-AX-16, `CubeIo.nowcastHourMean`). Measured against buscosun
 * Fusion 7 on the archive 16.09.–01.10.2026 (446 141 rows, 15 issue days, 389 station points; `audit/fusion-ausbau.md` §6l.4/§6m.3, rule
 * frozen before the build): Brier at 1–2 h +9,8 %* (station) / +11,8 %* (no station), 0–6 h +2,7/+3,1 %*, DE hits 0,33 → 0,52, nowhere
 * worse, every other variable and lead byte-identical (K11/K14). Fusion 8 = Fusion 7 (tables of data-repo commit 1aaec969 unchanged) + this.
 * Until the mirror carries `m<lead>.png` for a slot the engine sees one frame per hour and computes exactly Fusion 7. `?hm=0` = Fusion 7.
 */
export const FUSION8_NOWCAST_HOUR_MEAN = true;
/**
 * buscosun Fusion 9 (V-AW-33, Jan 04.10.2026: „ja schalte es default mäßig ein"): the stage `fs` compares a measurement with the model
 * value at the MINUTE of the measurement (`FuseCubeOptions.anchorAtObsTime`, linear between the two axis steps around it) instead of
 * the value of the first step within ±30 min. Not measured on the archive (it carries hourly values); measured at the road stations
 * (anchor gain +30 % with a measurement of 16:00 against +1 % with one of 16:30). A measurement on the full hour and every point
 * without a measurement compute exactly Fusion 8. Fusion 9 = Fusion 8 (tables of data-repo commit 1aaec969 unchanged) + this.
 * `CubeIo.anchorAtObsTime: false` (`?anc=0`) = Fusion 8.
 */
export const FUSION9_ANCHOR_AT_OBS_TIME = true;
/**
 * buscosun Fusion 10 (phase F10, autonomous session 07.10.2026, `audit/fusion-10.md`; status KANDIDAT until Jan's champion
 * decision after ≥ 4 mature track-P days): the stage `fs` leads the long range back to the climatology — for leads > 48 h the
 * fused distributions of T, Td, wind speed and gust are blended moment-true towards the engine's own climatology with weights
 * and a σ scale per variable × lead bin (`FuseCubeOptions.longRange`, module `longRange.ts`), FITTED on hindcast slots outside
 * the vault (2025-09-08 … 2026-09-21, 00 UTC, every third day; the development set of the bench was not used for the fit).
 * Evidence (development set, role B, CRPS skill vs station climatology before Fusion 10): wind 120–240 h −17 %, 240–336 h −54 %,
 * T 240–336 h +9,6 % with coverage 63 %. Measured on the bench: see the register entry `scripts/pruefstand/register/fusion-10.json`
 * and `audit/fusion-10.md` §3. Fusion 10 = Fusion 9 (tables of data-repo commit 1aaec969 unchanged) + this. Value 0 = Fusion 9.
 */
export const FUSION10_LONG_RANGE: 0 | 1 = 1;
/**
 * buscosun Fusion 11 (phase F11, autonomous session 07.10.2026, `audit/fusion-11.md`; status KANDIDAT): Fusion 10 with the two
 * acceptance defects of its track-R test removed and nothing else changed (`FuseCubeOptions.longRangeFix`, constants `FUSION11_*`
 * in `longRange.ts`): (1) V-F10-7 — the T bin 241–336 h of the long-range blend is the identity (the F10 fit had w = 1 there and
 * the σ scale 1,05 cost 0,2–0,4 % CRPS in track R, AT significant); (2) V-F10-8 — the AT/CH wind/gust climatology step no longer
 * narrows the 126–240 h bands below the champion's coverage (form chosen on the out-of-vault hindcast and the quick set by a rule
 * written before the numbers). Both corrections were derived from the vault result of Fusion 10 ⇒ the vault cells t 240–336 h
 * and ws 120–240 h are NOT blind for Fusion 11; track P stays the clean judge. Fusion 11 = Fusion 10 (tables of data-repo commit
 * 1aaec969 unchanged) + this. Value 0 = Fusion 10. Acts only together with `longRange: 1`.
 */
export const FUSION11_LONG_RANGE_FIX: 0 | 1 = 1;
/**
 * buscosun Fusion 12 (phase OF, autonomous session 08.10.2026, `audit/obs-fusion.md`; switched on by E-OF-4, see below): the anchor reads the DENSE measurement set of the mirror product `buscosun-data/obs/v1` — the OBS_DENSE_MAX nearest
 * 10-min stations of the point's country including the ≈ 1 100 precipitation-only gauges, with the measured dew point and the gauge
 * sums (`FuseCubeOptions.obsDense`, reader switch `CubeIo.obsDense` set by the stage; `?dense=0` = the six nearest full stations
 * = Fusion 11). The anchor math is unchanged; per variable the OBS_DENSE_ANCHOR_K best stations by spatialWeight among those that
 * carry it; the gauge options of OF-3 (occurrence anchor, gauge–radar factor) join only through `FUSION12_GAUGE` after the
 * pre-written rule of OF-4. Measurement source: since OF-1 every measurement (also of Fusion 11 on this branch) comes from
 * `obs/v1` instead of BrightSky/TAWES/SMN (`?obs=direct` = the providers) — not a stand of its own, named in the engine notes.
 * Fusion 12 = Fusion 11 (tables of data-repo commit 1aaec969 unchanged) + this. Value 0 = Fusion 11.
 * V-AF-9 (10.10.2026, before the stand was published; `audit/autobahn-fusion12-lueckenlos.md` §8.3): the reader hands the engine the
 * newest value PER VARIABLE of a station, each with its own stamp (`CubeIo.obsPerVar`, `?obsvar=0` = only the values at the
 * newest stamp) — in Germany the temperature stands 30 min behind the rain stamp in every half hour, and without this the reader
 * handed on no German temperature there. Part of Fusion 12 (the bench replay of fusion-12s always saw every variable at its stamp).
 * The stage NOTE does not mention it (a switch can take it back); the reader's own note does, per run (`obsNoteOf`).
 * V-AF-10 (E-AF-6, Jan 10.10.2026: way (a), before the stand was published; §8.4): the anchor paired a measurement only between two
 * axis steps or within 30 min of one, and the axis starts at the full hour — a temperature stamped (H − 1):20 was not paired from
 * H:00 to H:20, with any reader. Closed by the companion option `FUSION12_ANCHOR_BEFORE_AXIS` below.
 */
// Full test 08.10.2026 (development set, audit/obs-fusion.md §7): index +1,47 % against Fusion 9, +1,00 % against Fusion 11, G2/G4 green,
// G3 RED (q10–q90 coverage above the champion at t 6–48 h, ws 6–24 h, gust 0–48 h: the anchor tightens the error, the spread stays)
// ⇒ the stand stayed DEFINED BUT OFF (value 0) until Jan's decision.
// E-OF-4 (Jan 08.10.2026 evening, audit/obs-fusion.md §12): „buscosun Fusion 12 jetzt aktiv schalten, ohne Spur P, die beste Performance,
// im Optimum alle Gates grün" ⇒ value 1, and the stand is the bench candidate `fusion-12s` (commit bec557c) = the dense set PLUS the
// anchor-coupled σ of OF-6 (`anchorSigma`, companion option below): index +1,55 % against Fusion 9 (95 %: +1,36 … +1,79), G1/G2/G4
// green, G3 red in 3 of 27 cells (band width: T 0–6 h too narrow, wind 6–24 h and gust 24–48 h too wide) — nowhere significantly
// worse than Fusion 9. 12r (+1,58 %)
// was not chosen: G2 red in 7 cells (wind AT/CH > 48 h up to −4 %). Judged on the development set only — no track-P verdict
// (the Prüfstand champion stays Fusion 9 until Jan rules otherwise, E-OF-7). Value 1 switches the whole platform to Fusion 12.
export const FUSION12_OBS_DENSE: 0 | 1 = 1;
/**
 * Companion option of Fusion 12 (OF-6, `audit/obs-fusion.md` §10): the σ of T, wind speed and gust is tightened with the anchor,
 * σ·√max(f_min², 1 − a²·min(1, σ₁²/σ_τ²)) (`FuseCubeOptions.anchorSigma`, `anchorSigmaFactor` in `cubeSource.ts`; structure, no fit).
 * Switched WITH the stand: `?dense=0` takes both back (= Fusion 11). Value 0 = Fusion 12 without the σ coupling (the bench entry
 * `fusion-12`, G3 red in 6 cells) — not a stand of its own.
 */
export const FUSION12_ANCHOR_SIGMA: 0 | 1 = 1;
/**
 * Companion option of Fusion 12 (V-AF-10, E-AF-6, `audit/autobahn-fusion12-lueckenlos.md` §8.4): the anchor also pairs a measurement
 * stamped before the first axis step — with the native cube steps up to 3 h before it, the model value interpolated to the minute of
 * the measurement (`FuseCubeOptions.anchorBeforeAxis`; structure, no fit, acts only with `anchorAtObsTime`). Without it Fusion 12 had
 * no German temperature anchor in the first ≈ 20 min of every hour. A measurement on or after the first step computes as before; one
 * up to 30 min before it was paired already and is now compared with the model line at its minute instead of the value of the first
 * step (live, German stamp (H − 1):50: offsets move by ≈ 0,1 K). NOT part of the bench candidate fusion-12s: on its replay (dense
 * day files, three archive days 05.–07.10.2026, 365 stations) the option changes 0 / 855 / 38 of 5 250 160 values (T ≤ 0,11 K) —
 * no bench verdict of its own. Named fallback of its own: `CubeIo.anchorBeforeAxis: false` (`?ancpre=0`); `?dense=0` takes it back
 * with the stand. `false` = Fusion 12 without it.
 */
export const FUSION12_ANCHOR_BEFORE_AXIS = true;
/**
 * buscosun Fusion 13 (phase OF, step OF-9, autonomous session 22.10.2026 night, `audit/obs-fusion.md` §16; switched on by E-OF-15, see
 * below): the σ of T, Td, wind speed and gust is scaled with the table H (`FuseCubeOptions.sigmaScale: 6`, `fusion/sigmaScaleH.ts`,
 * GENERATED by `scripts/obsfusion/of9.mjs --fit`): one factor per lead row (1,5 · 4,5 · 15,5 · 36,5 h, run-out to 1 at 84,5 h) × 3-h class
 * of the VALID HOUR × country, fitted on the stage-1 run route of the hindcast with all eight slots per day (2026-06-18 … 09-13, 704
 * slots, 48,6 M rows, chain without anchor, 80 % q10–q90 coverage per cell, outside the vault and before the development set). T/Td rows
 * ≤ 6 h = 1 (V-OF-27); the gust rows ≤ 6 h carry the seasonal factor of the Tag-0 series (interpolated in the day of the year); the
 * WIND is not scaled (V-OF-30: the hour scale met the coverage but cost 0,5–5 % CRPS on its own fit rows — a shape, not a scale,
 * problem; the guard of the rule set every wind row to 1). Fusion 13 = Fusion 12 (tables of data-repo commit 1aaec969 unchanged) + this.
 * Value 0 = Fusion 12. Named fallback: `CubeIo.sigmaScaleHour: false` (`?sscale=0`) = Fusion 12.
 */
// Full test 22.10.2026 (development set 14.09.–21.10., 38 days, audit/obs-fusion.md §16.6; the bench candidate is `fusion-12x`, commit
// 2d0eb64e): index +2,05 % against Fusion 9 (95 %: +1,71 … +2,34) and **+0,13 % against Fusion 12** (95 %: +0,09 … +0,17, the first
// candidate since 12t/12u that beats 12s demonstrably); G1/G4 green, G2 red in ONE cell (Td 0–6 h AT, −0,0 %, significant at n 4 500),
// G3 red in 2 of 27 (T 0–6 h too narrow = the Fusion-12 line, wind 6–24 h too wide); 84 of 99 kern cells better than every single
// source. Gains where Fusion 12 was too wide (Td DE 6–48 h +1,1 … +2,1 %, gust 6–48 h all countries +1,0 … +1,3 %, T DE 6–48 h into the
// band); price: T 6–48 h in AT/CH below the band (AT 24–48 h 72 %, CRPS −0,3 %; V-OF-32, the summer hindcast chain without anchor against
// the autumn archive with anchor). NO track-P verdict: the acceptance of 12x/12z on track P runs from ≈ 03.11. (hypothesis H-OF-6).
// E-OF-15 (Jan 22.10.2026 night, audit/obs-fusion.md §16.7): „ich möchte dass du 12x live schaltest auf der kompletten website und
// buscosun fusion 13 nennst" ⇒ value 6; the stand is the bench candidate `fusion-12x`. Judged on the development set only, like Fusion 12
// (E-OF-4); the Prüfstand champion stays Fusion 9 (E-OF-7). Value 6 switches the whole platform to Fusion 13.
export const FUSION13_SIGMA_SCALE: 0 | 6 = 6;
/**
 * buscosun Fusion 14 (phase RUC, E-RUC-16, Jan 26.10.2026: „neues buscosun fusion 14 … icon ruc inkludiert bei der beimischung …
 * über den zeitraum bis 27 h"): the stage `fs` adds the 5-min precipitation of ICON-D2-RUC (`buscosun-data/ruc/v1`, hourly runs,
 * +27 h) as a precipitation member of its own family `ruc` (`FuseCubeOptions.rucMember`; reader `point/client/rucPoint.ts`, ONE
 * chunk column per point, newest run ≤ 3 h old). Per valid hour t the member is the mean rate of the twelve 5-min intervals in
 * (t − 60 min, t]; its skill ρ(τ) is the family row in `fusion/priors.ts` (`ACC.precipitation.ruc`, `ACC.precipOcc.ruc`), its error
 * correlation to the radar and to ICON-D2 in `CORR_PAIRS`. Value 2: an hour with a RUC member KEEPS the K-2 distribution like
 * an hour with a radar member (the learned hurdle, V-FL-18, does not replace it) — with value 1 the RUC acted only through its
 * pDry feature and every ρ-curve scored the same. FITTED 1–11 h on 23 hindcast slots 23.–26.10.2026 with the RUC station
 * series injected, truth W1, 82 470 pairs, frozen rule (`audit/niederschlag-ruc.md` §15): precipitation CRPS −3,2 % against
 * Fusion 13 (1–3 h −6,2 %, 4–6 h −1,9 %, 7–11 h −2,0 %, DE/AT/CH all better), Brier of P(wet) 1–11 h −1,5 % but 7–11 h +2,0 %
 * (V-RUC-26). A sample of four autumn days, NOT a track-P verdict (the hindcast carries no RUC, the Prüfstand cannot replay it);
 * 13–27 h is a SET run-out (no station series beyond 12 h). Nothing else changes: T, Td, wind, gust, clouds and every hour
 * without a RUC value compute byte-identical to Fusion 13. Fusion 14 = Fusion 13 (tables of data-repo commit 1aaec969
 * unchanged) + this. Value 0 = Fusion 13. Named fallback: `CubeIo.rucMember: false` (`?rucm=0`) = Fusion 13 (the point reads
 * no RUC chunk). Without the product (no `latest.json`, run older than `RUC_STALE_MS`, point outside the t1 domain, chunk
 * missing) the engine computes exactly Fusion 13 and says so.
 */
export const FUSION14_RUC_MEMBER: 0 | 1 | 2 = 2;
/**
 * buscosun Fusion 15, part 1 — the valley rule (task E1, 28.11.2026, `audit/fusion-15.md` §1; switched on by Jan 29.11.2026, task H):
 * PAP 4 does not continue a SEATED inversion (case C, base within DZ_SURFACE_M of the model ground) below the model ground; below its
 * base the point gets case A with Γ_eff over the whole difference (`FuseCubeOptions.valleyCaseA`, `VerticalInput.seatedCaseA`). A
 * lifted inversion and every other case are unchanged. Measured as rule (a) of D2 (frozen rule, sha256 90d36d80…; engine re-score
 * E1): point archive 14.09.–27.10.2026, 42 issue days, valley stations (dh ≤ −200 m, 65) MAE of T −0,260 K (90 %: −0,288 … −0,233),
 * control stations (|dh| ≤ 100 m, 241) −0,024 K; the hindcast carries no profile planes, there the rule never acts. Not measured
 * on the bench, no winter with profiles. Named fallback: `CubeIo.valleyCaseA: false` (`?valley=0`) = Fusion 14 (with `?mtn=0`).
 * Value false = Fusion 14.
 */
export const FUSION15_VALLEY_CASE_A = true;
/**
 * buscosun Fusion 15, part 2 — the mountain measurements (phase Fusion 15 „mountain", tasks B4/C, 28.11.2026; switched on with the stand,
 * Jan 29.11.2026): inside the box of the
 * mountain stations (`OBS_MTN_BOX`, the stations of imis/tirol/bz plus 50 km) the READER also loads the mountain file `obs/v1m`
 * (temperature of the three networks after `scripts/obs/mountainQc.mjs`, `scripts/obs/mountain-obs.mjs`) and hands the engine up to
 * `OBS_MTN_ADD` temperature-only measurements out of the 40 nearest temperature stations of obs/v1 and obs/v1m (`mountainObsOf` in
 * `cubeSource.ts`, outside `fuseCubePoint`); today's set stays as it is for every variable, and South Tyrol counts for points treated
 * as AT. The engine is unchanged: its dense anchor takes the six best for T by spatialWeight out of the union, wind and gust never see
 * the new measurements. A reader option, no `FuseCubeOptions` entry: the second part (`reader`) of the entry n 15 — with the stand
 * and this value on, `fusionStageIo()` sets `CubeIo.obsMountain: true`; `?mtn=0` takes only this part back. Without `obs/v1m` (missing,
 * older than `OBS_MTN_PRODUCT_MAX_AGE_MS`, point outside the box) the point computes Fusion 14 plus the valley rule and says so in its notes.
 * Not measured on the bench. Value 0 = the stand without the mountain measurements.
 */
export const FUSION15_OBS_MOUNTAIN: 0 | 1 = 1;
/**
 * buscosun Fusion 16 — the height rule (phase GM-T6/GM-T7, `audit/gletscher-schneemodell.md` §3s.5–§3s.7, `fusion/heightRule.ts`; built
 * on Jan's word of 05.12.2026 „baue alles fertig … wenn er besser performt wird er sofort eingeschaltet"): above the model ground the cube
 * temperature mixes in the free atmosphere from the pressure levels 925/850/700 hPa (weight 0 up to 100 m, 1 from 500 m, t3 at most
 * 0,7); on or below the model ground PAP 4 stays as in Fusion 15. Measured (GM-T7, frozen rule b8139eda…, unseen days 14.09.–31.10.):
 * better in t1/t2/t3, at night, in DE/AT/CH and on hills below 1 500 m. Number 16: the register switches a stand on only when every
 * number below it is on — the road candidate moved from 16 to 17 with this entry (it never was a stand). Value 0 = Fusion 15.
 * ON since 05.12.2026 (Jan: „erst einschalten, dann prüfen“) — switched on BEFORE the bench verdict; the Volltest against Fusion 15 follows.
 * Named fallback once on: `CubeIo.freeAtmT: false` (`?hr=0`); while off `?hr=1` turns it on for testing.
 */
export const FUSION16_HEIGHT_RULE: 0 | 1 = 1;
/**
 * buscosun Fusion 17 — the learned stage gives way to the height rule above the model ground (`learnedHeightShare` in `fusion/heightRule.ts`,
 * `audit/fusion-hoehe.md`, finding V-VS-1; Jan 01.01.2027 „gehe dem nach und korrigiere ihn und pushe ihn"). The learned temperature is mixed
 * with the value after PAP 4 and the height rule: learned alone up to 100 m above the model ground, the height rule alone from 500 m; the dew
 * point is only clipped to the new temperature. On and below the model ground nothing changes. Acts only together with `freeAtmT`
 * (`?hr=0` stays exactly Fusion 15). Measured on unseen days 05.–29.12.2026 (frozen rule 6fdd1ae1…): MAE of T above 600 m t1 4,25 → 1,14 K,
 * t2 6,51 → 1,31 K, t3 5,16 → 3,12 K. Not measured: summer, the bench. Value 0 = Fusion 16. Named fallback: `CubeIo.learnedHeight: false` (`?lh=0`).
 */
export const FUSION17_LEARNED_HEIGHT: 0 | 1 = 1;
/**
 * buscosun Fusion 18 — temperature and dew point of the first 48 h learned anew with winter days (`src/point/fusionFit/near.ts`, section
 * `near` of `point/fusion.client.json`, `audit/fusion-winterfit.md`; Jan 01.01.2027 „da hast du absolut mein Ja, Fusion 18 zu machen"). The fit
 * reads the value after PAP 4 and the height rule instead of the value at the model ground, so it needs no fade with height. From 49 h on,
 * for every other variable and with a table without the section: Fusion 17. Acts only together with `learnedHeight` (`?lh=0` stays exactly
 * Fusion 16). Measured on 23 unseen days 05.–30.12.2026 (frozen rule 1560bbed…, member before the anchor): MAE of T 1,24 → 1,14 K, of Td
 * 1,59 → 1,04 K, at stations the fit never saw 1,15 and 1,04 K; summer 2026 T and Td 0,04 K worse. No bench verdict. Value 0 = Fusion 17.
 * Named fallback: `CubeIo.learnedNear: false` (`?ln=0`).
 */
export const FUSION18_LEARNED_NEAR: 0 | 1 = 1;
/**
 * Candidate for buscosun Fusion 19 — the road weather stations (task G, 29.11.2026, `audit/fusion-15.md` §4; until 29.11. the third part
 * of the candidate entry n 15, moved to n 16 by Jan's ruling of 29.11. (task H), to n 17 on 05.12. when the height rule took n 16 and to n 18, then n 19 on 01.01.2027;
 * value 0 = NOT a stand): for points treated as DE inside
 * `OBS_ROAD_BOX` (the SWIS catalogue plus 50 km) the READER also loads `obs/v1r` (SWIS air temperature after the
 * frozen check chain and the offset per 3-h window of `audit/fusion-15/g/`, `scripts/obs/road-obs.mjs`; readings ≤ 45 min) into the
 * same pool as the mountain measurements — up to `OBS_MTN_ADD` temperature-only measurements out of the 40 nearest. The dew point stays
 * out (the station value takes td only from its own station of obs/v1). A reader part only: the register option `obsRoad` is the name
 * of the stand, the engine has no such option and ignores it. With the value on, `fusionStageIo()` sets `CubeIo.obsRoad: true` and
 * `?swis=0` is the fallback to Fusion 15; while off, `?swis=1` turns it on for testing. Not measured on the bench.
 */
export const FUSION19_OBS_ROAD: 0 | 1 = 0;

/** The `CubeIo` fields a stand (or the reader part of a stand) can be taken back with (`false` = the named fallback). */
export type FusionIoSwitch = 'nowcastHourMean' | 'anchorAtObsTime' | 'obsDense' | 'sigmaScaleHour' | 'rucMember' | 'obsMountain' | 'valleyCaseA' | 'obsRoad' | 'freeAtmT' | 'learnedHeight' | 'learnedNear';

export interface FusionRelease {
  /** The number of the stand: „buscosun Fusion <n>". Ascending, without gaps. */
  n: number;
  /** Display-only wording of the stand for the public explainer page (`/buscosun-fusion`, phase FX-UI, E-FXU-2) — at most 50 characters; the engine never reads it. */
  publicLabel?: string;
  /** Jan's ruling (ISO date) and where it is written down. */
  date: string;
  ref: string;
  /** The `FuseCubeOptions` entry this stand adds to the stage. A `false`/`0` value = the stand is defined but not switched. */
  option: string;
  value: number | boolean;
  /**
   * Companion options the stand adds and takes back TOGETHER with `option` (one stand, one switch, one note) — for a stand whose
   * measured candidate carries more than one engine option (Fusion 12 = `obsDense` + `anchorSigma`). Keys unique across stands and
   * never a base option; a `false`/`0` value is not written.
   */
  also?: Readonly<Record<string, number | boolean>>;
  /** What the stage note says when the stand is on. */
  note: string;
  /**
   * The `CubeIo` field that takes this stand back (`io[key] === false`) and, with `set`, the value a caller of the stage
   * must put into its `CubeIo` so the READER fetches what the stand needs (the hour-mean product of the mirror).
   */
  io?: { key: FusionIoSwitch; set?: true; flag: string };
  /**
   * Parts of the stand that act in the READER, not in the engine (Fusion 15: the mountain and the road measurements) — named in the entry
   * like the companions of `also` (Fusion 12), but with a `CubeIo` field of its own: with the stand and `value` on, `fusionStageIo()`
   * sets `io[key] = true` so the reader fetches what the part needs; `io[key] === false` (`flag`) takes back only this part, the
   * engine option of the stand stays. A `0` value is not written.
   */
  reader?: ReadonlyArray<{ key: FusionIoSwitch; value: 0 | 1; flag: string }>;
  /** Words behind the number of the stand before when this one is switched off (kept from the wording of 02.10.). */
  offLabel?: string;
  /** The input without which this stand computes exactly the stand before — named by parts that lack it. */
  needs?: 'measurement' | 'radar' | 'ruc';
}

/** The stands since the frozen „buscosun Fusion 6" (data-repo commit 1aaec969), oldest first. A new stand = a new entry at the end. */
export const FUSION_RELEASES: readonly FusionRelease[] = Object.freeze([
  {
    n: 7, publicLabel: 'Messanker für Wind verfeinert', date: '2026-10-01', ref: 'E-AX-14, audit/fusion-ausbau.md §6i',
    option: 'anchorWindKm', value: FUSION7_ANCHOR_WIND_KM,
    note: `Wind-Anker über die Messdistanz gedämpft (${FUSION7_ANCHOR_WIND_KM} km, E-AX-14)`, needs: 'measurement',
  },
  {
    n: 8, publicLabel: 'Radar als Stundenmittel', date: '2026-10-02', ref: 'E-AX-17, audit/fusion-ausbau.md §6l.4/§6m',
    option: 'nowcastHourMean', value: FUSION8_NOWCAST_HOUR_MEAN,
    note: 'Radar-Stundenmittel (E-AX-17)', io: { key: 'nowcastHourMean', set: true, flag: '?hm=0' },
    offLabel: 'Stundenmittel per Schalter aus', needs: 'radar',
  },
  {
    n: 9, publicLabel: 'Messanker zeitgenau', date: '2026-10-04', ref: 'V-AW-33, audit/autobahnwetter.md',
    option: 'anchorAtObsTime', value: FUSION9_ANCHOR_AT_OBS_TIME,
    note: 'Anker am Messzeitpunkt (V-AW-33)', io: { key: 'anchorAtObsTime', flag: '?anc=0' }, needs: 'measurement',
  },
  {
    n: 10, publicLabel: 'Langfrist überarbeitet', date: '2026-10-07', ref: 'Phase F10, audit/fusion-10.md (Kandidat, Champion-Entscheidung = Jan)',
    option: 'longRange', value: FUSION10_LONG_RANGE,
    note: 'Langfrist zur Klimatologie zurückgeführt (> 48 h, gefittete Gewichte je Größe und Vorlauf-Bin, F10)',
  },
  {
    n: 11, publicLabel: 'Langfrist nachjustiert', date: '2026-10-07', ref: 'Phase F11, audit/fusion-11.md (Kandidat, Champion-Entscheidung = Jan)',
    option: 'longRangeFix', value: FUSION11_LONG_RANGE_FIX,
    note: 'Langfrist-Korrekturen: T 241–336 h Identität, Windschritt AT/CH ohne Bandverengung bei 126–240 h (F11)',
  },
  {
    n: 12, publicLabel: 'dichteres Messnetz', date: '2026-10-08', ref: 'E-OF-4, audit/obs-fusion.md §12 (Kandidat fusion-12s; Prüfstand-Champion bleibt 9 bis E-OF-7); Leser je Größe mit eigenem Stempel: V-AF-9, audit/autobahn-fusion12-lueckenlos.md §8.3; Anker paart auch vor dem Achsenbeginn: V-AF-10, §8.4',
    option: 'obsDense', value: FUSION12_OBS_DENSE, also: { anchorSigma: FUSION12_ANCHOR_SIGMA, anchorBeforeAxis: FUSION12_ANCHOR_BEFORE_AXIS },
    note: 'Anker auf dem dichten Messsatz aus obs/v1 (Niederschlagsstationen, gemessener Taupunkt) und σ an den Anker gekoppelt (Phase OF, OF-6)', io: { key: 'obsDense', set: true, flag: '?dense=0' },
    offLabel: 'dichter Messsatz per Schalter aus', needs: 'measurement',
  },
  {
    n: 13, publicLabel: 'Spannen je Tageszeit geeicht', date: '2026-10-22', ref: 'E-OF-15, audit/obs-fusion.md §16.7 (Kandidat fusion-12x, Volltest +0,13 % gegen Fusion 12; Prüfstand-Champion bleibt 9 bis E-OF-7; Abnahme Spur P ab ≈ 03.11.)',
    option: 'sigmaScale', value: FUSION13_SIGMA_SCALE,
    note: 'σ von T, Td und Böe je Tagesstunde, Vorlauf und Land skaliert (Tabelle H aus der Lauf-Route mit acht Slots je Tag, Böe ≤ 6 h mit Saisonfaktor; Wind unverändert; Phase OF, OF-9)', io: { key: 'sigmaScaleHour', flag: '?sscale=0' },
    offLabel: 'Stundenskala per Schalter aus',
  },
  {
    n: 14, publicLabel: 'stündliche Kurzfristläufe im Niederschlag', date: '2026-10-26', ref: 'E-RUC-16, audit/niederschlag-ruc.md §15 (Fit 1–11 h an 23 Hindcast-Slots 23.–26.10. mit den RUC-Stationsreihen gegen W1: Niederschlag-CRPS −3,2 % gegen 13; 13–27 h gesetzt; kein Spur-P-Urteil, Prüfstand-Champion bleibt 9 bis E-OF-7)',
    option: 'rucMember', value: FUSION14_RUC_MEMBER,
    note: 'ICON-D2-RUC (5-min-Niederschlag, stündlich frisch, +27 h) als eigener Niederschlags-Member mit gefitteter ρ-Kurve 1–11 h und gesetztem Auslauf bis 27 h; eine RUC-Stunde behält K-2 wie eine Radar-Stunde (Phase RUC, E-RUC-16)', io: { key: 'rucMember', set: true, flag: '?rucm=0' },
    offLabel: 'RUC-Member per Schalter aus', needs: 'ruc',
  },
  {
    // Jan 29.11.2026 (task H): entry 15 REDEFINED before it was ever live — until then a candidate with value off and three parts
    // (valley rule, mountain and road measurements); now the valley rule and the mountain measurements, both on. The road part is n 17 (n 16 until 05.12.).
    n: 15, publicLabel: 'Kaltluft in Tälern, Bergstationen', date: '2026-11-29', ref: 'Jan 29.11.2026 (Aufgabe H): Talregel E1 (D2 Regel (a), audit/fusion-15.md §1) + Bergmessungen B4/C (§2, E2 „beide“); eingeschaltet ohne Prüfstand-Urteil; Eintrag 15 vor dem ersten Einschalten neu gefasst (vorher Kandidat mit Straßenwetter, das jetzt n 16 ist); Rückweg FUSION_CURRENT = 14',
    option: 'valleyCaseA', value: FUSION15_VALLEY_CASE_A,
    note: 'Talregel: unter der Basis einer aufsitzenden Inversion Fall A statt Fall C (PAP 4); Temperatur zusätzlich aus den Bergstationen (obs/v1m: IMIS, Land Tirol, Südtirol nach der Bergprüfung), bis 6 Messungen nur für T aus den 40 nächsten Stationen, nur in der Box der Stationen',
    io: { key: 'valleyCaseA', flag: '?valley=0' },
    reader: [{ key: 'obsMountain', value: FUSION15_OBS_MOUNTAIN, flag: '?mtn=0' }],
    offLabel: 'Talregel per Schalter aus',
  },
  {
    n: 16, publicLabel: 'Temperatur in der Höhe', date: '2026-12-05', ref: 'Jan 05.12.2026: Höhenregel aus GM-T6/GM-T7 (audit/gletscher-schneemodell.md §3s.5–§3s.7; Messung GM-T7 b8139eda…, ungesehen 14.09.–31.10.); Prüfstand-Volltest gegen Fusion 15 §3s.7',
    option: 'freeAtmT', value: FUSION16_HEIGHT_RULE,
    note: 'Höhenregel: über dem Modellboden die Temperatur der freien Atmosphäre aus 925/850/700 hPa (Gewicht ab 100 m, voll ab 500 m, t3 höchstens 0,7); im Tal und am Modellboden wie Fusion 15',
    io: { key: 'freeAtmT', flag: '?hr=0' },
    offLabel: 'Höhenregel per Schalter aus',
  },
  {
    n: 17, publicLabel: 'Gipfel ohne Station', date: '2027-01-01', ref: 'Jan 01.01.2027: Temperaturfehler V-VS-1 (audit/fusion-hoehe.md; Regel 6fdd1ae1…, ungesehen 05.–29.12.2026); ohne Prüfstand-Urteil',
    option: 'learnedHeight', value: FUSION17_LEARNED_HEIGHT,
    note: 'Lernstufe der Temperatur tritt über dem Modellboden hinter die Höhenregel zurück (ab 100 m, ganz ab 500 m); am Modellboden und im Tal wie Fusion 16',
    io: { key: 'learnedHeight', flag: '?lh=0' },
    offLabel: 'Höhenvorrang per Schalter aus',
  },
  {
    n: 18, publicLabel: 'Winter gelernt', date: '2027-01-01', ref: 'Jan 01.01.2027: „da hast du absolut mein Ja, Fusion 18 zu machen“ (audit/fusion-winterfit.md; Regel 1560bbed…, ungesehen 05.–30.12.2026); ohne Prüfstand-Urteil',
    option: 'learnedNear', value: FUSION18_LEARNED_NEAR,
    note: 'Temperatur und Taupunkt bis 48 h aus der Tabelle mit Wintertagen (Eingang nach der Höhenregel); ab 49 h und für alle anderen Größen wie Fusion 17',
    io: { key: 'learnedNear', flag: '?ln=0' },
    offLabel: 'Wintertabelle per Schalter aus',
  },
  {
    n: 19, publicLabel: 'Straßenwetterstationen', date: '2026-11-29', ref: 'Straßenwetter G (audit/fusion-15.md §4), bis 29.11. dritter Teil des Kandidaten n 15, bis 05.12. Kandidat n 16, bis 01.01.2027 n 17/18; Kandidat (Wert aus, kein Stand; nicht am Prüfstand gemessen)',
    option: 'obsRoad', value: FUSION19_OBS_ROAD,
    note: 'Temperatur in DE zusätzlich aus den Straßenwetterstationen (obs/v1r: SWIS nach Prüfkette und Versatz), im selben Pool wie die Bergstationen',
    io: { key: 'obsRoad', set: true, flag: '?swis=0' },
    offLabel: 'Straßenmessungen per Schalter aus', needs: 'measurement',
  },
] as const);

/** The stand the stage rests on: buscosun Fusion 6 — its options, set by the stage with the learned tables. */
export const FUSION_BASE = 6;
/** Display-only wording of the base stand (explainer page, E-FXU-2); the engine never reads it. */
export const FUSION_BASE_PUBLIC_LABEL = 'Lernstufe aus dem Archiv';
export const FUSION_BASE_OPTIONS = Object.freeze({ learnedSpeed: true, learnedPrecip: true, learnedAtPoint: true, learnedClouds: true, priorShrink: false } as const);
export const FUSION_BASE_NOTE = 'Lernstufe mit learnedSpeed, learnedPrecip, learnedAtPoint, learnedClouds, ohne Klimatologie-Schritt';

const isOn = (r: FusionRelease): boolean => r.value !== false && r.value !== 0;

export const FUSION_BRAND = 'buscosun Fusion';
/** The newest stand that is switched on in the code — the number every part of the platform is named after. */
export const FUSION_CURRENT: number = FUSION_RELEASES.reduce((n, r) => (isOn(r) && r.n === n + 1 ? r.n : n), FUSION_BASE);
export const fusionName = (n: number): string => `${FUSION_BRAND} ${n}`;
export const FUSION_NAME = fusionName(FUSION_CURRENT);

export interface FusionStage {
  /** The stand actually computed: the newest one below which nothing is switched off. */
  version: number;
  /** „buscosun Fusion 9", or „buscosun Fusion 7 (Stundenmittel per Schalter aus)" behind a switch. */
  label: string;
  /** The `FuseCubeOptions` of the stage: base (Fusion 6) plus every stand that is on, in the order of the stands. */
  options: Record<string, number | boolean>;
  /** The stage note behind the label (base, then one fragment per stand that is on). */
  note: string;
  current: boolean;
}

/**
 * The stage `fs` as it is computed. `off(r)` = this stand is taken back by the caller (the engine asks its `CubeIo`:
 * `io[r.io.key] === false`). A stand that is off does not hide the later ones (their options still apply — the wording
 * and behaviour of `?hm=0` since 04.10.), but the label is the number below the first one that is off.
 */
export function fusionStage(off: (r: FusionRelease) => boolean = () => false): FusionStage {
  const options: Record<string, number | boolean> = { ...FUSION_BASE_OPTIONS };
  const notes: string[] = [FUSION_BASE_NOTE];
  let version = FUSION_BASE, firstOff: FusionRelease | null = null;
  for (const r of FUSION_RELEASES) {
    const on = isOn(r) && !off(r);
    if (on) {
      options[r.option] = r.value;
      for (const [k, v] of Object.entries(r.also ?? {})) if (v !== false && v !== 0) options[k] = v;
      notes.push(r.note);
      if (!firstOff && r.n === version + 1) version = r.n;
    }
    // a stand that is defined but not switched by VALUE is simply absent; only a caller switch (io) earns the „per Schalter aus" label
    else if (isOn(r)) firstOff ??= r;
  }
  const label = `${fusionName(version)}${firstOff?.offLabel ? ` (${firstOff.offLabel})` : ''}`;
  return { version, label, options, note: notes.join(', '), current: version === FUSION_CURRENT };
}

/** The `CubeIo` entries of the newest stage for a caller outside the browser default (producers): tables, stage, reader switches. */
export function fusionStageIo(): { learnedSource: 'json'; climaSource: 'json'; stackSource: 'json'; stage: 'fs' } & Partial<Record<FusionIoSwitch, true>> {
  const io: { learnedSource: 'json'; climaSource: 'json'; stackSource: 'json'; stage: 'fs' } & Partial<Record<FusionIoSwitch, true>> = { learnedSource: 'json', climaSource: 'json', stackSource: 'json', stage: 'fs' };
  for (const r of FUSION_RELEASES) {
    if (isOn(r) && r.io?.set) io[r.io.key] = true;
    if (isOn(r)) for (const p of r.reader ?? []) if (p.value) io[p.key] = true;
  }
  return io;
}

/** The stage note of the engine starts with this; `fusionStageNote` writes it, `fusionVersionOfNotes` reads it. */
export const FUSION_STAGE_NOTE_PREFIX = 'stage:fs — neueste Stufe (';
export const fusionStageNote = (s: FusionStage, tail: string): string => `${FUSION_STAGE_NOTE_PREFIX}${s.label}): ${s.note}${tail}`;

/** The stand a forecast was computed with, read from its notes — `null`: computed without the stage (no learned tables). */
export function fusionVersionOfNotes(notes: readonly string[]): number | null {
  for (const n of notes) {
    if (!n.startsWith(FUSION_STAGE_NOTE_PREFIX + FUSION_BRAND + ' ')) continue;
    const v = parseInt(n.slice(FUSION_STAGE_NOTE_PREFIX.length + FUSION_BRAND.length + 1), 10);
    if (Number.isInteger(v)) return v;
  }
  return null;
}

/** The stand of a data product from its engine block (`version`, else the number in `name`) — `null` when it names none. */
export function fusionVersionOfEngine(engine: { name?: unknown; version?: unknown } | null | undefined): number | null {
  if (typeof engine?.version === 'number' && Number.isInteger(engine.version)) return engine.version;
  const m = typeof engine?.name === 'string' ? /^buscosun Fusion (\d+)$/.exec(engine.name) : null;
  return m ? Number(m[1]) : null;
}

/** Is a published product behind the code? `true` ⇒ the next producer run must not be skipped as a repeat. */
export const fusionProductBehind = (engine: { name?: unknown; version?: unknown } | null | undefined): boolean => fusionVersionOfEngine(engine) !== FUSION_CURRENT;

/**
 * The parts of the platform that used to call the live path and reach buscosun Fusion through the entry
 * `getFusionForecast(opts, part)` (`fusionForecast.ts`, phase FR-2, `audit/fusion-release.md` §8). A part that is `on` computes
 * the newest stand of the stage `fs` (cube, radar, measurement, DWD UV in DE); a part that is off calls the live path exactly as
 * before. E-FR-3 (Jan 06.10.2026): every part is switched on after its measurement (§8.4), not before. A new stand needs nothing
 * here — every part that is on follows it by itself; a new part is a new line. `?pf=cube` / `?pf=live` force all parts.
 */
export type FusionPartId = 'route' | 'event' | 'section' | 'notify' | 'sea' | 'stars';
export interface FusionPart { id: FusionPartId; name: string; on: boolean; ref: string }
export const FUSION_PARTS: readonly FusionPart[] = Object.freeze([
  // E-FR-7 (Jan 06.10.2026: „nutze es einfach, die Zeit ist erstmal nicht so wichtig"): on despite K2 cold (+0,7 s, §8.6).
  // E-FR-5 (Jan 07.10.2026, option a): an hour without a wind direction (V-FR-5) stays without one in every part — no arrow,
  // „keine Richtung", no head-/tailwind in the tour time; never read as 0° = north (§8.11).
  // E-FR-6 (Jan 07.10.2026: load time irrelevant as long as it does not get extreme): event and notifications on together, so
  // that a notification and the event page rate the days from the same forecast.
  { id: 'route', name: 'Routenplaner', on: true, ref: 'audit/fusion-release.md §8.10' },
  { id: 'event', name: 'Eventplaner', on: true, ref: 'audit/fusion-release.md §8.11' },
  { id: 'section', name: 'Vertikalschnitt / 3D / Föhn', on: true, ref: 'audit/fusion-release.md §8.11' },
  { id: 'notify', name: 'Benachrichtigungen', on: true, ref: 'audit/fusion-release.md §8.11' },
  // Phase AM (Jan 19.11.2026): wind and gusts at the sample points of a leg on /seewetter. This part has NO live path behind it
  // (`src/sea/seaTripData.ts`): off, `?pf=live` or a failed cube read is "keine Daten", never another model.
  { id: 'sea', name: 'Seewetter · Etappe', on: true, ref: 'audit/seewetter-ausfahrt.md §1.2' },
  // Stargazing (Jan 02.01.2027): temperature, dew point and wind at a place for five nights; no live path behind it (`src/stars/snWeather.ts`).
  // The chance of a clear sky does not come from here but straight from the cube, the same way as the map of the page.
  { id: 'stars', name: 'Sternennacht · Ort', on: true, ref: 'docs/superpowers/specs/2027-01-02-sternennacht-design.md' },
] as const);
export const fusionPartOn = (id: FusionPartId): boolean => FUSION_PARTS.find((p) => p.id === id)?.on === true;

/** Which path actually delivered a set of forecasts of a part: the cube (`fc.cube` set), the live path (off, `?pf=live` or
 *  its fallback after an error) or both. null when none arrived. Read by the texts that name the origin (V-FR-10). */
export type FusionSource = 'fusion' | 'live' | 'mixed';
export function fusionSourceOf(fcs: ReadonlyArray<{ cube?: unknown } | null | undefined>): FusionSource | null {
  const got = fcs.filter((f): f is { cube?: unknown } => f != null);
  if (!got.length) return null;
  const cube = got.filter((f) => f.cube != null).length;
  return cube === got.length ? 'fusion' : cube === 0 ? 'live' : 'mixed';
}

/** The origin as the page says it: the stand of buscosun Fusion the client computed, or the live path that stood in for it. */
export function fusionSourceText(src: FusionSource | null | undefined): string {
  if (src === 'fusion') return FUSION_NAME;
  if (src === 'live') return 'Live-Punktvorhersage';
  if (src === 'mixed') return `${FUSION_NAME} + Live-Punktvorhersage (Rückfall)`;
  return FUSION_BRAND;
}
