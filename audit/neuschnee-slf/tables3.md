# NS3 — distribution correction, test set (freeze3.json)

freeze3 e5906edc14c89941073f6ed0c1b5225a56ac05bc6e211cbb49a7bdde78f2d50e · NS freeze 566f93996ea5740c7ac502fffc5f343586b5985ee43d09b1ac78c4e255da014b · table bytes of all fitted parameters 9498

## day0: 26154 test readings at 99 sites

fit: {"t":2.77,"rhoTrain":115.4,"fObsSnowDays":0.272,"fFcSnowDays":0.411,"ownRegionMaps":["north","inner","south"],"trainReadings":28539}

### all

| form | water (HNW): within · median · event bias · n | depth (HN) | POD | FAR | dry days ≥ 1 mm | season water (ρ meas.) | season depth (96) | verdict | gain 5–95 %: Δbias · ΔFAR · Δseason |
|---|---|---|---|---|---|---|---|---|---|
| Fusion 15 uncorrected | 55 % · 0,795 · −24 % · n 1358 | 56 % · 0,906 · −7 % · n 3305 | 96 % | 36 % | 16 % | +16 % | +28 % |  |  |
| (a) trace threshold | 55 % · 0,795 · −24 % · n 1358 | 56 % · 0,906 · −8 % · n 3305 | 78 % | 18 % | 5 % | +0 % | +11 % | slightly better | −0…−0 · −19…−17 · −17…−14 |
| (b) quantile map, one for all | 55 % · 1,082 · +4 % · n 1358 | 54 % · 1,202 · +26 % · n 3305 | 96 % | 36 % | 16 % | +52 % | +68 % | not better | +26…+29 · +0…+0 · +33…+40 |
| (c) quantile map per region | 57 % · 1,032 · −0 % · n 1358 | 54 % · 1,202 · +23 % · n 3305 | 96 % | 36 % | 16 % | +49 % | +65 % | not better | +22…+26 · +0…+0 · +30…+38 |
| (d) threshold + quantile map | 50 % · 0,81 · −19 % · n 1358 | 48 % · 0,82 · −6 % · n 3305 | 78 % | 18 % | 5 % | −5 % | +5 % | slightly better | +4…+6 · −19…−17 · −23…−18 |

### ge2000

| form | water (HNW): within · median · event bias · n | depth (HN) | POD | FAR | dry days ≥ 1 mm | season water (ρ meas.) | season depth (96) | verdict | gain 5–95 %: Δbias · ΔFAR · Δseason |
|---|---|---|---|---|---|---|---|---|---|
| Fusion 15 uncorrected | 48 % · 0,722 · −30 % · n 198 | 53 % · 0,896 · −4 % · n 581 | 95 % | 33 % | 18 % | −2 % | +27 % |  |  |
| (a) trace threshold | 48 % · 0,722 · −31 % · n 198 | 53 % · 0,896 · −5 % · n 581 | 74 % | 18 % | 7 % | −15 % | +11 % | not better | −1…+0 · −17…−13 · −15…−10 |
| (b) quantile map, one for all | 50 % · 0,965 · −5 % · n 198 | 51 % · 1,202 · +30 % · n 581 | 95 % | 33 % | 19 % | +29 % | +67 % | not better | +18…+29 · +0…+0 · +24…+36 |
| (c) quantile map per region | 51 % · 0,964 · −7 % · n 198 | 49 % · 1,241 · +37 % · n 581 | 95 % | 33 % | 19 % | +35 % | +75 % | not better | +17…+27 · +0…+0 · +26…+51 |
| (d) threshold + quantile map | 40 % · 0,733 · −25 % · n 198 | 42 % · 0,801 · −2 % · n 581 | 74 % | 18 % | 7 % | −19 % | +5 % | not better | +1…+8 · −17…−13 · −22…−13 |

### north

| form | water (HNW): within · median · event bias · n | depth (HN) | POD | FAR | dry days ≥ 1 mm | season water (ρ meas.) | season depth (96) | verdict | gain 5–95 %: Δbias · ΔFAR · Δseason |
|---|---|---|---|---|---|---|---|---|---|
| Fusion 15 uncorrected | 61 % · 0,873 · −18 % · n 555 | 59 % · 0,995 · +1 % · n 1229 | 97 % | 34 % | 13 % | +21 % | +34 % |  |  |
| (a) trace threshold | 61 % · 0,873 · −18 % · n 555 | 59 % · 0,995 · +1 % · n 1229 | 82 % | 18 % | 5 % | +10 % | +21 % | slightly better |  |
| (b) quantile map, one for all | 56 % · 1,191 · +12 % · n 555 | 53 % · 1,34 · +37 % · n 1229 | 97 % | 34 % | 14 % | +61 % | +78 % | not better |  |
| (c) quantile map per region | 61 % · 1,081 · +2 % · n 555 | 57 % · 1,202 · +25 % · n 1229 | 97 % | 34 % | 14 % | +47 % | +62 % | not better |  |
| (d) threshold + quantile map | 58 % · 0,919 · −11 % · n 555 | 53 % · 0,961 · +6 % · n 1229 | 82 % | 18 % | 5 % | +9 % | +20 % | slightly better |  |

### inner

| form | water (HNW): within · median · event bias · n | depth (HN) | POD | FAR | dry days ≥ 1 mm | season water (ρ meas.) | season depth (96) | verdict | gain 5–95 %: Δbias · ΔFAR · Δseason |
|---|---|---|---|---|---|---|---|---|---|
| Fusion 15 uncorrected | 53 % · 0,763 · −26 % · n 742 | 54 % · 0,851 · −12 % · n 1797 | 95 % | 37 % | 17 % | +14 % | +24 % |  |  |
| (a) trace threshold | 53 % · 0,763 · −26 % · n 742 | 54 % · 0,851 · −13 % · n 1797 | 75 % | 17 % | 5 % | −4 % | +4 % | slightly better |  |
| (b) quantile map, one for all | 56 % · 1,021 · +1 % · n 742 | 54 % · 1,162 · +18 % · n 1797 | 95 % | 37 % | 17 % | +48 % | +61 % | not better |  |
| (c) quantile map per region | 57 % · 1,008 · −2 % · n 742 | 55 % · 1,141 · +16 % · n 1797 | 95 % | 37 % | 17 % | +46 % | +59 % | not better |  |
| (d) threshold + quantile map | 46 % · 0,767 · −22 % · n 742 | 45 % · 0,756 · −13 % · n 1797 | 75 % | 17 % | 5 % | −12 % | −4 % | slightly better |  |

### south

| form | water (HNW): within · median · event bias · n | depth (HN) | POD | FAR | dry days ≥ 1 mm | season water (ρ meas.) | season depth (96) | verdict | gain 5–95 %: Δbias · ΔFAR · Δseason |
|---|---|---|---|---|---|---|---|---|---|
| Fusion 15 uncorrected | 31 % · 0,549 · −47 % · n 61 | 52 % · 0,849 · −11 % · n 279 | 99 % | 43 % | 17 % | −6 % | +28 % |  |  |
| (a) trace threshold | 31 % · 0,549 · −47 % · n 61 | 52 % · 0,849 · −12 % · n 279 | 83 % | 25 % | 6 % | −21 % | +8 % | not better |  |
| (b) quantile map, one for all | 39 % · 0,769 · −29 % · n 61 | 53 % · 1,185 · +20 % · n 279 | 99 % | 43 % | 18 % | +22 % | +67 % | not better |  |
| (c) quantile map per region | 41 % · 1,063 · −3 % · n 61 | 37 % · 1,602 · +65 % · n 279 | 99 % | 43 % | 18 % | +65 % | +125 % | not better |  |
| (d) threshold + quantile map | 25 % · 0,538 · −47 % · n 61 | 43 % · 0,721 · −12 % · n 279 | 83 % | 25 % | 6 % | −29 % | −3 % | not better |  |

### heldBackSites

| form | water (HNW): within · median · event bias · n | depth (HN) | POD | FAR | dry days ≥ 1 mm | season water (ρ meas.) | season depth (96) | verdict | gain 5–95 %: Δbias · ΔFAR · Δseason |
|---|---|---|---|---|---|---|---|---|---|
| Fusion 15 uncorrected | 57 % · 0,782 · −24 % · n 654 | 55 % · 0,92 · −4 % · n 1690 | 96 % | 36 % | 17 % | +19 % | +34 % |  |  |
| (a) trace threshold | 57 % · 0,782 · −24 % · n 654 | 55 % · 0,92 · −5 % · n 1690 | 78 % | 20 % | 6 % | +4 % | +18 % | slightly better |  |
| (b) quantile map, one for all | 60 % · 1,065 · +3 % · n 654 | 52 % · 1,202 · +30 % · n 1690 | 96 % | 36 % | 17 % | +56 % | +76 % | not better |  |
| (c) quantile map per region | 61 % · 1,002 · −2 % · n 654 | 53 % · 1,202 · +25 % · n 1690 | 96 % | 36 % | 17 % | +51 % | +70 % | not better |  |
| (d) threshold + quantile map | 52 % · 0,799 · −19 % · n 654 | 46 % · 0,832 · −2 % · n 1690 | 78 % | 20 % | 6 % | −0 % | +12 % | slightly better |  |

### winter2526NotHeld

| form | water (HNW): within · median · event bias · n | depth (HN) | POD | FAR | dry days ≥ 1 mm | season water (ρ meas.) | season depth (96) | verdict | gain 5–95 %: Δbias · ΔFAR · Δseason |
|---|---|---|---|---|---|---|---|---|---|
| Fusion 15 uncorrected | 53 % · 0,823 · −23 % · n 704 | 56 % · 0,89 · −10 % · n 1615 | 96 % | 37 % | 14 % | +12 % | +22 % |  |  |
| (a) trace threshold | 53 % · 0,823 · −24 % · n 704 | 56 % · 0,89 · −11 % · n 1615 | 78 % | 17 % | 4 % | −4 % | +5 % | slightly better |  |
| (b) quantile map, one for all | 51 % · 1,115 · +4 % · n 704 | 56 % · 1,202 · +22 % · n 1615 | 96 % | 37 % | 15 % | +47 % | +60 % | not better |  |
| (c) quantile map per region | 55 % · 1,083 · +2 % · n 704 | 55 % · 1,202 · +21 % · n 1615 | 96 % | 37 % | 15 % | +47 % | +60 % | not better |  |
| (d) threshold + quantile map | 48 % · 0,851 · −18 % · n 704 | 49 % · 0,81 · −9 % · n 1615 | 78 % | 17 % | 4 % | −10 % | −2 % | slightly better |  |

## day3 — THIN (19 sites only, train = one winter): 4267 test readings at 19 sites

fit: {"t":2.13,"rhoTrain":110.5,"fObsSnowDays":0.206,"fFcSnowDays":0.368,"ownRegionMaps":["inner"],"trainReadings":3105}

### all

| form | water (HNW): within · median · event bias · n | depth (HN) | POD | FAR | dry days ≥ 1 mm | season water (ρ meas.) | season depth (96) | verdict | gain 5–95 %: Δbias · ΔFAR · Δseason |
|---|---|---|---|---|---|---|---|---|---|
| Fusion 15 uncorrected | 13 % · 0,283 · −70 % · n 188 | 23 % · 0,392 · −60 % · n 458 | 93 % | 57 % | 29 % | −9 % | +1 % |  |  |
| (a) trace threshold | 13 % · 0,273 · −71 % · n 188 | 22 % · 0,383 · −61 % · n 458 | 73 % | 44 % | 14 % | −33 % | −26 % | not better | −2…−1 · −15…−11 · −31…−19 |
| (b) quantile map, one for all | 35 % · 0,715 · −20 % · n 188 | 35 % · 0,998 · +8 % · n 458 | 93 % | 57 % | 29 % | +104 % | +127 % | not better | +41…+62 · +0…+0 · +91…+143 |
| (c) quantile map per region | 31 % · 0,664 · −26 % · n 188 | 36 % · 0,921 · +1 % · n 458 | 93 % | 57 % | 29 % | +93 % | +115 % | not better | +37…+55 · +0…+0 · +82…+131 |
| (d) threshold + quantile map | 22 % · 0,442 · −46 % · n 188 | 30 % · 0,576 · −28 % · n 458 | 73 % | 44 % | 14 % | +5 % | +17 % | slightly better | +17…+32 · −15…−11 · +4…+25 |

### ge2000

| form | water (HNW): within · median · event bias · n | depth (HN) | POD | FAR | dry days ≥ 1 mm | season water (ρ meas.) | season depth (96) | verdict | gain 5–95 %: Δbias · ΔFAR · Δseason |
|---|---|---|---|---|---|---|---|---|---|
| Fusion 15 uncorrected | 8 % · 0,267 · −73 % · n 40 | 15 % · 0,303 · −71 % · n 40 | 82 % | 27 % | 13 % | −53 % | −49 % |  |  |
| (a) trace threshold | 8 % · 0,206 · −76 % · n 40 | 15 % · 0,213 · −74 % · n 40 | 52 % | 15 % | 5 % | −71 % | −69 % | not better | −3…−3 · −12…−12 · −18…−18 |
| (b) quantile map, one for all | 28 % · 0,571 · −35 % · n 40 | 28 % · 0,63 · −29 % · n 40 | 82 % | 27 % | 13 % | −5 % | +2 % | slightly better | +38…+38 · +0…+0 · +48…+48 |
| (c) quantile map per region | 23 % · 0,503 · −41 % · n 40 | 25 % · 0,551 · −36 % · n 40 | 82 % | 27 % | 13 % | −13 % | −6 % | slightly better | +32…+32 · +0…+0 · +40…+40 |
| (d) threshold + quantile map | 10 % · 0,198 · −66 % · n 40 | 13 % · 0,176 · −62 % · n 40 | 52 % | 15 % | 3 % | −62 % | −59 % | not better | +8…+8 · −12…−12 · −9…−9 |

### north

| form | water (HNW): within · median · event bias · n | depth (HN) | POD | FAR | dry days ≥ 1 mm | season water (ρ meas.) | season depth (96) | verdict | gain 5–95 %: Δbias · ΔFAR · Δseason |
|---|---|---|---|---|---|---|---|---|---|
| Fusion 15 uncorrected | 8 % · 0,395 · −58 % · n 13 ⚠ | 35 % · 0,52 · −51 % · n 52 | 97 % | 60 % | 26 % | +45 % | +21 % |  |  |
| (a) trace threshold | 8 % · 0,395 · −59 % · n 13 ⚠ | 35 % · 0,52 · −53 % · n 52 | 83 % | 48 % | 15 % | +16 % | −3 % | slightly better |  |
| (b) quantile map, one for all | 54 % · 1,016 · +18 % · n 13 ⚠ | 33 % · 1,348 · +36 % · n 52 | 97 % | 60 % | 27 % | +248 % | +191 % | not better |  |
| (c) quantile map per region | 54 % · 1,016 · +18 % · n 13 ⚠ | 33 % · 1,348 · +36 % · n 52 | 97 % | 60 % | 27 % | +248 % | +191 % | not better |  |
| (d) threshold + quantile map | 46 % · 0,767 · −18 % · n 13 ⚠ | 29 % · 0,872 · −2 % · n 52 | 83 % | 48 % | 15 % | +102 % | +69 % | not better |  |

### inner

| form | water (HNW): within · median · event bias · n | depth (HN) | POD | FAR | dry days ≥ 1 mm | season water (ρ meas.) | season depth (96) | verdict | gain 5–95 %: Δbias · ΔFAR · Δseason |
|---|---|---|---|---|---|---|---|---|---|
| Fusion 15 uncorrected | 15 % · 0,287 · −69 % · n 150 | 21 % · 0,395 · −60 % · n 342 | 92 % | 57 % | 32 % | −7 % | −0 % |  |  |
| (a) trace threshold | 15 % · 0,282 · −70 % · n 150 | 21 % · 0,385 · −62 % · n 342 | 72 % | 44 % | 16 % | −32 % | −27 % | not better |  |
| (b) quantile map, one for all | 35 % · 0,723 · −15 % · n 150 | 36 % · 1,034 · +7 % · n 342 | 92 % | 57 % | 32 % | +107 % | +123 % | not better |  |
| (c) quantile map per region | 31 % · 0,664 · −22 % · n 150 | 37 % · 0,921 · −2 % · n 342 | 92 % | 57 % | 32 % | +92 % | +107 % | not better |  |
| (d) threshold + quantile map | 21 % · 0,442 · −42 % · n 150 | 32 % · 0,576 · −30 % · n 342 | 72 % | 44 % | 15 % | +5 % | +13 % | slightly better |  |

### south

| form | water (HNW): within · median · event bias · n | depth (HN) | POD | FAR | dry days ≥ 1 mm | season water (ρ meas.) | season depth (96) | verdict | gain 5–95 %: Δbias · ΔFAR · Δseason |
|---|---|---|---|---|---|---|---|---|---|
| Fusion 15 uncorrected | 4 % · 0,194 · −82 % · n 25 ⚠ | 20 % · 0,365 · −65 % · n 64 | 94 % | 53 % | 18 % | −44 % | −12 % |  |  |
| (a) trace threshold | 4 % · 0,194 · −83 % · n 25 ⚠ | 20 % · 0,352 · −67 % · n 64 | 72 % | 37 % | 8 % | −61 % | −39 % | not better |  |
| (b) quantile map, one for all | 20 % · 0,493 · −54 % · n 25 ⚠ | 31 % · 0,835 · −10 % · n 64 | 94 % | 53 % | 18 % | +21 % | +90 % | slightly better |  |
| (c) quantile map per region | 20 % · 0,493 · −54 % · n 25 ⚠ | 31 % · 0,835 · −10 % · n 64 | 94 % | 53 % | 18 % | +21 % | +90 % | slightly better |  |
| (d) threshold + quantile map | 16 % · 0,294 · −72 % · n 25 ⚠ | 22 % · 0,461 · −46 % · n 64 | 72 % | 37 % | 8 % | −42 % | −9 % | slightly better |  |

### heldBackSites

| form | water (HNW): within · median · event bias · n | depth (HN) | POD | FAR | dry days ≥ 1 mm | season water (ρ meas.) | season depth (96) | verdict | gain 5–95 %: Δbias · ΔFAR · Δseason |
|---|---|---|---|---|---|---|---|---|---|
| Fusion 15 uncorrected | 8 % · 0,269 · −71 % · n 62 | 26 % · 0,462 · −55 % · n 156 | 93 % | 60 % | 33 % | −7 % | +18 % |  |  |
| (a) trace threshold | 8 % · 0,269 · −72 % · n 62 | 25 % · 0,451 · −57 % · n 156 | 72 % | 49 % | 16 % | −31 % | −12 % | not better |  |
| (b) quantile map, one for all | 44 % · 0,723 · −21 % · n 62 | 32 % · 1,151 · +23 % · n 156 | 93 % | 60 % | 33 % | +111 % | +169 % | not better |  |
| (c) quantile map per region | 37 % · 0,661 · −28 % · n 62 | 32 % · 1,141 · +16 % · n 156 | 93 % | 60 % | 33 % | +100 % | +155 % | not better |  |
| (d) threshold + quantile map | 26 % · 0,497 · −44 % · n 62 | 29 % · 0,631 · −14 % · n 156 | 72 % | 49 % | 16 % | +13 % | +44 % | not better |  |

### winter2526NotHeld

| form | water (HNW): within · median · event bias · n | depth (HN) | POD | FAR | dry days ≥ 1 mm | season water (ρ meas.) | season depth (96) | verdict | gain 5–95 %: Δbias · ΔFAR · Δseason |
|---|---|---|---|---|---|---|---|---|---|
| Fusion 15 uncorrected | 15 % · 0,309 · −70 % · n 126 | 21 % · 0,381 · −62 % · n 302 | 93 % | 55 % | 26 % | −9 % | −8 % |  |  |
| (a) trace threshold | 15 % · 0,277 · −71 % · n 126 | 21 % · 0,375 · −64 % · n 302 | 74 % | 41 % | 13 % | −34 % | −33 % | not better |  |
| (b) quantile map, one for all | 30 % · 0,71 · −19 % · n 126 | 37 % · 0,947 · +0 % · n 302 | 93 % | 55 % | 27 % | +101 % | +104 % | not better |  |
| (c) quantile map per region | 28 % · 0,691 · −24 % · n 126 | 38 % · 0,909 · −6 % · n 302 | 93 % | 55 % | 27 % | +91 % | +94 % | not better |  |
| (d) threshold + quantile map | 21 % · 0,438 · −48 % · n 126 | 31 % · 0,527 · −36 % · n 302 | 74 % | 41 % | 13 % | +1 % | +2 % | slightly better |  |

Source of the measurements: WSL-Institut für Schnee- und Lawinenforschung SLF, https://www.slf.ch (CC BY 4.0).
