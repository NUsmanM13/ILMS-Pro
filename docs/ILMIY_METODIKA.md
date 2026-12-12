# ILMS 5.1 — ilmiy-metodik asoslar

Bu hujjatda tizimning uchta ilmiy-tahliliy moduli tasvirlangan: ularning algoritmlari, formulalari, parametrlari, tekshiruvi va cheklovlari.
Hujjatni dissertatsiyaning «Tadqiqot metodikasi» va «Tajriba-sinov ishlari» boblari uchun asos sifatida ishlatish mumkin
(mavzu: «Innovatsion yondashuv asosida bo'lajak informatika o'qituvchilarining kasbiy kompetentsiyalarini rivojlantirish didaktik
tizimini takomillashtirish»). 5.0 versiyada o'quv jarayoni uchta dasturiy majmuaga ajratildi (0-bo'lim).

| № | Modul | Kod | Sahifalar |
|---|---|---|---|
| 1 | Neyrotarmoq — bilimni modellashtirish va individual ta'lim traektoriyasi | `src/services/neuro.js` | `/learn/neural/…`, `/teacher/neuro`, `/admin/neuro` |
| 2 | IRT asosidagi kompyuterlashtirilgan adaptiv test (CAT) | `src/services/irt.js`, `src/services/exam.js` | `/quiz`, `/teacher/irt`, `/admin/irt` |
| 3 | Pedagogik tajriba-sinov va matematik-statistik qayta ishlash | `src/services/experiment.js`, `src/lib/statistics.js` | `/teacher/experiments`, `/admin/experiments` |

> **Muhim.** Demo bazadagi o'quv tarixi, test javoblari va tajriba ballari **sintetik**: ular `scripts/seed-science.js` dagi generativ
> model bilan yaratilgan va faqat tizim imkoniyatlarini ko'rsatish uchun mo'ljallangan. Quyidagi jadvallardagi sonlar ham shu sintetik
> ma'lumotlardan olingan. Dissertatsiyada faqat real tajriba natijalaridan foydalanish kerak.

---

## 0. Uch dasturiy majmua (5.0)

O'quv mazmuni yagona tuzilmada saqlanadi: **fan → dars → reja → o'quv element**. Mazmunni o'zlashtirish usuli rejimga bog'liq,
test banki esa alohida modul (oddiy, IRT-adaptiv, koeffitsiyentli testlar) bo'lib, kurs bo'limlariga (darslarga) bog'lanadi.

### 0.1. «Elementar» — qat'iymas (fuzzy) mantiq asosidagi baholash

1. **Element bahosi.** Har bir o'quv elementda $n = 5$ ta test, har biri $1/n = 0{,}2$ ball:
   $\mu_e = k / n \in \{0;\,0{,}2;\,0{,}4;\,0{,}6;\,0{,}8;\,1\}$, bu yerda $k$ — to'g'ri javoblar soni.
   $\mu_e \ge \mu^* = 0{,}6$ bo'lsa element o'zlashtirilgan (sozlama `fuzzy_pass`). Qayta topshirishda $\mu_e = \max$ (eng yaxshi urinish).
2. **Lingvistik o'zgaruvchi** «o'zlashtirish» (L. Zadeh):
   past $= \mathrm{trap}(0, 0, 0{,}3, 0{,}5)$, o'rta $= \mathrm{tri}(0{,}3, 0{,}55, 0{,}8)$, yuqori $= \mathrm{trap}(0{,}6, 0{,}8, 1, 1)$.
3. **Agregatsiya (reja ← elementlar, dars ← rejalar, fan ← darslar)** — Mamdani xulosasi. Kirishlar:
   $A = \frac{1}{m}\sum_i \mu_i$ (o'rtacha), $W = \min_i \mu_i$ (eng zaif bo'lak; o'rganilmagan bo'lak $= 0$).
   Qoidalar (AND = min, agregatsiya = max):

   | A \ W | past | o'rta | yuqori |
   |---|---|---|---|
   | **past** | past | past | past |
   | **o'rta** | past | o'rta | yuqori |
   | **yuqori** | o'rta | yuqori | yuqori |

   Defazzifikatsiya — og'irlik markazi: $c = \int x\,\mu(x)\,dx / \int \mu(x)\,dx$ (101 nuqta). Chiqish shkalasi normallashtiriladi:
   $S = (c - c_{\min}) / (c_{\max} - c_{\min})$, bu yerda $c_{\min} \approx 0{,}20$, $c_{\max} \approx 0{,}85$ — «past» va «yuqori» termlarining
   og'irlik markazlari (aks holda a'lo natija ham 0,85 dan oshmaydi).
4. **5 ballik baho:** $S \ge 0{,}85 \to 5$, $S \ge 0{,}70 \to 4$, $S \ge 0{,}50 \to 3$, aks holda 2.

Misollar ($A$, $W$ → $S$): (1; 1) → 1,00 «yuqori» (5); (0,73; 0,6) → 0,84 «yuqori» (4); (0,8; 0,2) → 0,54 «o'rta» (3); (0,6; 0,6) → 0,54 «o'rta» (3);
(0,73; 0,2) → 0,37 «past» (2) — o'rtacha baland bo'lsa ham bitta o'zlashtirilmagan bo'lak natijani pasaytiradi. Bu qat'iy
o'rtacha arifmetikdan farqli ravishda **bilimlar tizimining yaxlitligini** hisobga oladi. Kod: `src/services/fuzzy.js`.

### 0.2. «Adaptiv» — uch darajali ma'ruzalar

Har bir dars uchun uchta ma'ruza: **oddiy** (asosiy tushunchalar va atamalar), **o'rtacha** (to'liq nazariy mazmun),
**murakkab** (tahlil, nazorat savollari, topshiriqlar, amaliy ish). Har bir darajada test; $\mu \ge 0{,}6$ (sozlama `adaptive_level_pass`)
bo'lsa keyingi daraja, murakkab darajadan so'ng keyingi dars ochiladi. Yuqori darajada ketma-ket ikki marta $\mu < 0{,}6$ bo'lsa,
tizim oldingi darajani takrorlashni tavsiya etadi (qayta yo'naltirish). Qulflangan darajaga kirish/javob yuborish server tomonida bloklangan.

### 0.3. «Neyrotarmoq» — majburiy elementlar

Har bir element **1** (majburiy) yoki **0** (qo'shimcha) deb belgilanadi. Majburiy element o'zlashtirilmaguncha
($\mu \ge 0{,}8$, sozlama `neural_mastery`) unga bog'liq elementlar (bilim grafidagi oldingi majburiy elementlar) yopiq. Qo'shimcha
elementlar o'tkazib yuborilishi mumkin; ularni qachon o'tkazib yuborish mumkinligini 1-bo'limdagi model tavsiya qiladi.

### 0.4. Darslik asosidagi demo kontent

Seeder A.I. Ashirovaning «Ta'lim nazariyasi» darsligidan (2025) 22 dars, 85 reja, 223 o'quv element, 15 amaliy ish, 188 glossariy
atamasini yuklaydi. Element testlari (1 115 ta, 6 turda) va bob banklari (628 ta) matndan avtomatik yaratilgan: bo'sh joyni to'ldirish
(glossariy atamalari distraktor sifatida), ta'rifni tanlash, atamani almashtirish orqali to'g'ri/noto'g'ri, ro'yxatlardan bir nechta javob,
glossariydan moslashtirish. Yakuniy test darslikning «Test savollari» bo'limidan olingan. **Savollar ekspert tekshiruvidan o'tkazilishi kerak.**

---

## 1. Neyrotarmoq moduli

### 1.1. Muammo

An'anaviy elektron kurslarda hamma talaba mavzularni bir xil, chiziqli tartibda o'tadi. Bunda kuchli talaba o'zi biladigan mavzularga
vaqt sarflaydi, zaif talaba esa tayanch bilimi yetarli bo'lmagan holda qiyin mavzuga o'tib ketadi. Modulning maqsadi — har bir talaba
uchun uning **bilim holati** va **o'zlashtirish tarixi** asosida keyingi qadamni avtomatik tavsiya qilish. Tavsiya to'rt xil bo'ladi:

* qiyinroq mavzuga to'g'ridan-to'g'ri o'tish;
* qayta o'zlashtirish (takrorlash);
* tayanch mavzuni mustahkamlash;
* qo'shimcha mavzuni o'tkazib yuborish.

### 1.2. Model tuzilishi (uch qatlamli gibrid)

**1-qatlam. Bayes bilim kuzatuvi** (Bayesian Knowledge Tracing, BKT; Corbett & Anderson, 1995).
Har bir juftlik (talaba *u*, mavzu *e*) uchun yashirin holat bor: mavzu o'zlashtirilgan yoki o'zlashtirilmagan.
Kuzatuv — mavzu testidagi har bir savolga berilgan javob.

* To'g'ri javobdan keyin:  P(L | 1) = P(L)(1 − S) / [P(L)(1 − S) + (1 − P(L))·G]
* Xato javobdan keyin:     P(L | 0) = P(L)·S / [P(L)·S + (1 − P(L))(1 − G)]
* O'rganish o'tishi:       P(L)ₜ₊₁ = P(L | obs) + (1 − P(L | obs))·T

Parametrlar standart qiymatlari quyidagicha; ularni `/admin/settings` da o'zgartirish mumkin:

| Parametr | Ma'nosi | Qiymati |
|---|---|---|
| P(L₀) | Boshlang'ich bilim ehtimoli | 0.25 |
| T | O'zlashtirish ehtimoli | 0.15 |
| S | Adashish ehtimoli (biladi, lekin xato qiladi) | 0.10 |
| G | Taxmin ehtimoli (bilmaydi, lekin topadi; 4 variantli test uchun ≈ 0.20–0.25) | 0.20 |

Mahorat mezoni P(L) ≥ 0.95 ga teng («o'zlashtirilgan» holati).

**2-qatlam. Unutish.** Bu qatlam darajali (power-law) eslab qolish modeliga asoslangan (Ebbinghaus, 1885; Wixted & Ebbesen, 1991; FSRS, Ye va boshq., 2022).

* Eslab qolish ehtimoli: R(Δt) = (1 + Δt / (9·Sₛ))⁻¹. Bu yerda Sₛ — xotira barqarorligi, ya'ni R 90% gacha tushadigan vaqt (kunlarda), Δt — oxirgi mashqdan beri o'tgan vaqt.
* Barqarorlikning dastlabki qiymati: S₀ = 3 kun.
* Muvaffaqiyatli takrorlashdan keyin: Sₛ ← Sₛ·(1 + 0.8·k), bunda k = min(1; 0.3 + Δt/Sₛ). Bu oraliqli takrorlash effekti: kech qilingan muvaffaqiyatli takrorlash xotirani ko'proq mustahkamlaydi.
* Xato javobdan keyin: Sₛ ← max(S₀; 0.5·Sₛ).
* **Samarali o'zlashtirish:** M = P(L₀) + (P(L) − P(L₀))·R(Δt). Bilim nolga emas, boshlang'ich darajaga qarab so'nadi.
* Yangi kuzatuvdan oldin P(L) o'rniga M olinadi. Shu tarzda unutish BKT ning apriori ehtimoliga kiradi.

**3-qatlam. Sun'iy neyron tarmoq** (ko'p qatlamli perseptron, MLP). Arxitektura: 8 → 12 (tanh) → 6 (tanh) → 1 (sigmoid).

p̂ = σ( w₃ᵀ · tanh( W₂ · tanh( W₁x + b₁ ) + b₂ ) + b₃ )

Kirish belgilari x (o'qitish to'plami bo'yicha standartlashtiriladi):

| № | Belgi | Hisoblanishi |
|---|---|---|
| x₁ | Tayanch mavzular o'rtacha o'zlashtirishi | M̄ (bilim grafidagi oldingi mavzular) |
| x₂ | Eng zaif tayanch mavzu | min M |
| x₃ | Kurs bo'yicha o'rtacha o'zlashtirish | M̄ (talaba urinib ko'rgan mavzular) |
| x₄ | Mavzu qiyinligi | d = (xato + 1)/(urinish + 2) — Laplas tekislashi, talabaning o'z natijasi hisobga olinmaydi |
| x₅ | O'zlashtirish chegarasidan uzoqlik | (mavzu o'rni − birinchi bajarilmagan mavzu o'rni)/N |
| x₆ | Talabaning umumiy aniqligi | (to'g'ri + 1)/(urinish + 2) |
| x₇ | Oxirgi faollikdan o'tgan vaqt | ln(1 + kun)/ln 31 |
| x₈ | Tayanch mavzu belgisi | 0/1 |

Bashorat qilinadigan qiymat y — talaba mavzu testini **birinchi urinishda** to'liq to'g'ri yechadimi (1 — ha, 0 — yo'q).

O'qitish sozlamalari:

* Yo'qotish funksiyasi: binar kross-entropiya + L2 regulyarizatsiya (λ = 10⁻³).
* Optimizator: Adam (Kingma & Ba, 2015), η = 0.01, β₁ = 0.9, β₂ = 0.999; mini-batch 32; Glorot initsializatsiyasi.
* Erta to'xtatish: o'qitish to'plamidagi talabalarning 15 foizi validatsiyaga ajratiladi. Validatsiya log-loss 40 davr davomida yaxshilanmasa, o'qitish to'xtaydi.
* Ma'lumot sizib chiqishining oldini olish: o'qitish to'plami hodisalarni **xronologik qayta o'ynash** orqali quriladi. Har bir namunaning belgilari faqat shu paytgacha ma'lum bo'lgan ma'lumotdan hisoblanadi. Test to'plami **talabalar bo'yicha** ajratiladi (80/20), bundan tashqari talabalar bo'yicha 5 qismli kross-validatsiya ham o'tkaziladi.
* Taqqoslanadigan bazaviy modellar: (a) logistik regressiya — xuddi shu belgilar bilan; (b) «BKT + bilim grafi» — mavzu bo'yicha kuzatuv bo'lmasa, apriori sifatida tayanch mavzular o'zlashtirishi olinadi.
* Metrikalar: aniqlik (accuracy), ROC AUC, log-loss, Brier ko'rsatkichi, kalibrlash jadvali (ishonchlilik diagrammasi). Belgilar ahamiyati permutatsiya usuli bilan baholanadi (Breiman, 2001): belgi qiymatlari aralashtirilganda AUC qanchaga kamayishi.
* Agar model o'qitilmagan bo'lsa (kuzatuvlar 40 tadan kam), p̂ o'rniga BKT bashorati ishlatiladi: p̂ = M(1 − S) + (1 − M)G.

### 1.3. Tavsiya algoritmi (yaqin rivojlanish zonasi)

L. S. Vygotskiyning yaqin rivojlanish zonasi (ZPD) tushunchasi miqdoriy shaklga keltirilgan. Bunda Wilson va boshq. (2019) aniqlagan
«85% qoidasi» qo'llanadi: o'rganish eng samarali bo'ladigan muvaffaqiyat ehtimoli taxminan 0.85 ga teng.

**Pedagogik foydalilik funksiyasi:**

  U(e) = exp( −(p̂ₑ − p*)² / (2σ²) ) · (1 + β·dₑ) · (1 + γ·tₑ)

Bu yerda p* = 0.85, σ = 0.10, β = 0.5 (qiyinroq mavzu afzal), γ = 0.25 (tayanch mavzu ustuvor), tₑ — tayanch mavzu belgisi.

| Tavsiya | Shart |
|---|---|
| **Keyingi mavzu** | Bajarilmagan va tayanchlari tayyor (M ≥ 0.5 yoki bajarilgan) mavzular ichida U eng katta bo'lgani |
| **Qiyinroq mavzuga to'g'ridan-to'g'ri o'tish** | U eng katta bo'lgan mavzudan oldin bajarilmagan mavzular bor va ular o'tkazib yuboriladi; yoki keyingi mavzudan oldinda turgan mavzu uchun p̂ ≥ 0.65 (p* − 2σ) va barcha tayanchlari uchun M ≥ 0.60 |
| **Tayanch mavzuni mustahkamlash** | Keyingi mavzu uchun p̂ < 0.50 va eng zaif tayanch mavzuda M < 0.70 |
| **Qayta o'zlashtirish** | Bajarilgan mavzu uchun M < 0.60; ustuvorlik (1 − M)·w, tayanch mavzu uchun w = 1.5. Talaba «takrorlash testi»ni yechadi: dars holati o'zgarmaydi, P(L) va Sₛ yangilanadi |
| **O'tkazib yuborish mumkin** | Qo'shimcha mavzu uchun p̂ ≥ 0.90 (ZPD dan yuqori — «juda oson») |

Har bir tavsiyada uning sonli asosi ko'rsatiladi (M, R, Sₛ, p̂, d, U). Shu sababli tavsiyani talaba ham, o'qituvchi ham tushunib, tekshira oladi.

### 1.4. Bilim grafi

Mavzular orasidagi «tayanch → keyingi» bog'lanishlarni o'qituvchi `/teacher/neuro/graph/:kurs` sahifasida belgilaydi.
Faqat oldingi mavzularni tanlash mumkin, shuning uchun grafda sikl hosil bo'lmaydi. Agar mavzuga bog'lanish belgilanmagan bo'lsa,
kurs tartibidagi oldingi tayanch mavzu avtomatik ravishda tayanch hisoblanadi.

### 1.5. Namunaviy natijalar (sintetik ma'lumotlar, 58 talaba, 927 kuzatuv)

| Model | Aniqlik | ROC AUC | Log-loss | Brier |
|---|---|---|---|---|
| MLP (neyrotarmoq) | 0.812 | 0.811 | 0.413 | 0.129 |
| Logistik regressiya | 0.796 | 0.770 | 0.435 | 0.137 |
| BKT + bilim grafi | 0.726 | 0.694 | 0.591 | 0.201 |

5 qismli kross-validatsiya natijalari (AUC):

* MLP: 0.688 ± 0.066
* Logistik regressiya: 0.657 ± 0.077
* BKT: 0.639 ± 0.031

Juft t-mezon: MLP va logistik regressiya o'rtasida t = 3.04, p = 0.038; MLP va BKT o'rtasida t = 2.65, p = 0.057.
Real ma'lumotlarda bu jadvalni `/admin/neuro` sahifasi avtomatik hisoblaydi.

---

## 2. IRT asosidagi adaptiv test (CAT)

### 2.1. Model

Ikki parametrli logistik model (2PL; Birnbaum, 1968; Lord, 1980) ishlatiladi:

  Pᵢ(θ) = 1 / (1 + exp(−aᵢ(θ − bᵢ)))

Bu yerda θ — talabaning bilim darajasi (logit), bᵢ — savol qiyinligi, aᵢ — savolning farqlash qobiliyati.
Sozlamalarda Rasch (1PL, a = 1) modelini ham tanlash mumkin. Kalibrlanmagan savollar uchun boshlang'ich qiymatlar
daraja bo'yicha olinadi: 3 → b = −1, 4 → b = 0, 5 → b = +1; a = 1.

### 2.2. Test algoritmi

1. **Qobiliyatni baholash — EAP** (Bock & Mislevy, 1982): θ̂ = ∫θ·L(θ)φ(θ)dθ / ∫L(θ)φ(θ)dθ.
   * L(θ) = Π Pᵢ(θ)^uᵢ (1 − Pᵢ(θ))^(1−uᵢ); φ — N(0, 1) apriori taqsimot.
   * Integral 81 nuqtali kvadratura bilan hisoblanadi, θ ∈ [−4; 4].
   * SE(θ̂) — aposterior taqsimotning standart chetlanishi.
2. **Savol tanlash:** Fisher axboroti Iᵢ(θ̂) = aᵢ²Pᵢ(1 − Pᵢ) eng katta bo'lgan savol tanlanadi.
   Savollar haddan tashqari ko'p ishlatilmasligi uchun «randomesque» usuli qo'llanadi (Kingsbury & Zara, 1989): eng informativ 3 ta savoldan biri tasodifiy olinadi.
3. **To'xtatish qoidasi:** SE(θ̂) ≤ 0.30 bo'lganda test to'xtaydi (bu ishonchlilik ≈ 1 − SE² ≈ 0.91 ga mos keladi), lekin kamida 5 ta savol beriladi.
   Rejalashtirilgan savollar soni tugaganda yoki bank tugaganda ham test to'xtaydi.
4. **Ball:** test xarakteristik funksiyasi asosida hisoblanadi — 100·(1/N)·Σ Pᵢ(θ̂), ya'ni fan savollar bankidagi kutilgan to'g'ri javoblar ulushi.
   Baho universitet shkalasi bo'yicha qo'yiladi (86/71/56).
5. Har bir javobdan keyingi θ̂, SE va savol axboroti bazaga yoziladi. Natija sahifasida θ traektoriyasi ±SE sohasi bilan ko'rsatiladi.

### 2.3. Savollarni kalibrlash (`/teacher/irt`)

1. **Dastlabki baho — PROX usuli** (Cohen, 1979; Wright & Stone, 1979):
   * b = √(1 + σθ²/2.89) · ln((N − s)/s);
   * a = r_bis/√(1 − r_bis²) — biserial korrelyatsiyadan (Lord & Novick, 1968).
2. **Aniqlashtirish — 5 iteratsiya.** Har bir iteratsiyada:
   * har bir sessiya uchun θ̂ EAP bilan hisoblanadi;
   * har bir savol uchun logistik model logit P = αθ + β maksimal haqiqatga o'xshashlik usulida baholanadi (Nyuton–Rafson, ridge-apriori λ = 0.5); bundan a = α, b = −β/α;
   * shkala θ̂ ~ (0; 1) ga keltiriladi.
3. Chegaralar: a ∈ [0.3; 2.5], b ∈ [−3; 3]. Savol kalibrlanishi uchun kamida 20 ta javob kerak (bu qiymat sozlanadi).
4. Sahifada quyidagilar ko'rsatiladi: test axborot funksiyasi I(θ) = Σ aᵢ²Pᵢ(1 − Pᵢ) va o'lchov xatosi SE(θ) = 1/√I(θ).

### 2.4. Simulyatsion tekshiruv (`npm run sim:cat`)

Monte-Karlo tajribasi sharoitlari:

* 1000 sinaluvchi, θ ~ N(0, 1);
* 120 savolli bank: a ~ U(0.8; 2.0), b ~ N(0, 1).

| Rejim | RMSE | Bias | r(θ, θ̂) | O'rtacha uzunlik | O'rtacha SE |
|---|---|---|---|---|---|
| Tasodifiy test, 20 savol | 0.392 | 0.029 | 0.923 | 20.0 | 0.384 |
| CAT, 20 savol | **0.287** | 0.002 | **0.959** | 20.0 | 0.272 |
| CAT, SE ≤ 0.30 | 0.304 | 0.015 | 0.954 | **17.1** | 0.297 |

Xulosa: bir xil uzunlikda CAT o'lchov xatosini (RMSE) 27% ga kamaytiradi. Kvadratik xatolar bo'yicha juft t-mezon: t = −9.13, ν = 999, p < 0.0001.
SE ≤ 0.30 rejimida esa CAT tasodifiy 20 savolli testdan aniqroq natijani o'rtacha 17 ta savolda beradi.

---

## 3. Pedagogik tajriba-sinov moduli

### 3.1. Tajriba dizayni

* Ikki guruh: tajriba guruhi (TG) va nazorat guruhi (NG); har biriga bir yoki bir nechta akademik guruh biriktiriladi.
* Ikki kesim: aniqlovchi (pre) va nazorat (post).
* Ballarni kiritish usullari: qo'lda, test markazi natijalaridan, qaydnomadan (JN + ON + YN) yoki Excel/CSV faylidan
  (ustunlar: `Kod | Rol (T/N) | Oldin | Keyin`).
* Har bir talabaga anonim kod beriladi (masalan, `T3-07`). Excel hisobotda faqat shu kodlar chiqadi, ismlar ko'rsatilmaydi.
* Barcha ballar 100 ballik shkalaga keltiriladi. O'zlashtirish darajalari: past < 55, qoniqarli 55–70, yaxshi 71–85, yuqori ≥ 86.

### 3.2. Hisoblanadigan ko'rsatkichlar

| Ko'rsatkich | Formula / usul | Manba |
|---|---|---|
| Tavsifiy statistika | n, X̄, s, Me, min–max, asimmetriya G₁, ekstsess G₂ | — |
| Uelch t-mezoni | t = (X̄₁ − X̄₂)/√(s₁²/n₁ + s₂²/n₂); ν — Uelch–Sattertueyt formulasi; 95% IO | Welch, 1947 |
| Mann–Uitni U | rang yig'indisi, bog'langan ranglarga va uzluksizlikka tuzatish, normal yaqinlashuv | Mann & Whitney, 1947 |
| Pirson χ² | 2×4 jadval (o'zlashtirish darajalari); kutilgan chastota 5 dan kichik bo'lsa, ogohlantirish beriladi | Pearson, 1900 |
| Levene (Brown–Forsythe) | mediana atrofidagi absolyut chetlanishlar bo'yicha F-mezon | Brown & Forsythe, 1974 |
| Juft t-mezon | guruh ichida pre → post o'zgarish | — |
| Cohen d, Hedges g | d = (X̄₁ − X̄₂)/s_p; g = d·(1 − 3/(4N − 9)); d uchun 95% IO | Cohen, 1988; Hedges & Olkin, 1985 |
| Mezon quvvati | 1 − β = Φ(\|d\|·√(n₁n₂/(n₁ + n₂)) − z₁₋α/₂); kerakli hajm n = 2((z₁₋α/₂ + z₁₋β)/d)² | Cohen, 1988 |
| Normallashgan o'sish | ⟨g⟩ = (X̄_post − X̄_pre)/(100 − X̄_pre) (guruh va individual) | Hake, 1998 |
| Samaradorlik koeffitsienti | η = X̄_TG/X̄_NG; η* = η_post/η_pre | Pedagogik tadqiqotlar amaliyoti |
| Asosiy mezon | o'sishlar (post − pre) farqi bo'yicha Uelch t va Cohen d | — |

**Mezonni avtomatik tanlash:** agar biror guruhda n < 15 yoki |asimmetriya| > 1 bo'lsa, xulosa noparametrik Mann–Uitni mezoniga
asoslanadi; aks holda Uelch t-mezoniga asoslanadi. Xulosa matni avtomatik tuziladi. Unda quyidagilar baholanadi: guruhlarning dastlabki
bir jinsliligi, yakuniy farq, ta'sir kuchi, mezon quvvati va o'sish ko'rsatkichlari.

### 3.3. Statistik modul aniqligi (`npm run verify:stats`)

Modulning barcha funksiyalari SciPy 1.18 (`scipy.stats`) natijalari bilan solishtirilgan. Tekshirilgan funksiyalar: Uelch, Styudent va juft t-mezonlar,
Mann–Uitni, Pirson χ², Levene, asimmetriya, ekstsess, kritik qiymatlar va Φ⁻¹. Eng katta farq — |Δ| < 10⁻⁷.
Taqsimotlar quyidagicha hisoblanadi: t va F — regulyarlangan to'liqsiz beta funksiya orqali; χ² — to'liqsiz gamma funksiya orqali (Lentz uzluksiz kasri).

### 3.4. Tajriba o'tkazish tartibi (tavsiya)

1. Tajribadan oldin kerakli hajmni hisoblang. Kutilayotgan ta'sir d ≈ 0.6 bo'lsa, α = 0.05 va 80% quvvat uchun har guruhda taxminan 44 talaba kerak.
   Tizim mavjud natija bo'yicha kerakli hajmni ham ko'rsatadi.
2. `/teacher/experiments/new` sahifasida mavzu, gipoteza, metodika, TG/NG guruhlari, fan va test banki kiritiladi.
3. Aniqlovchi kesim natijalari kiritiladi va guruhlarning bir jinsliligi tekshiriladi (p ≥ α bo'lishi kerak).
4. TG «Neyrotarmoq» rejimida o'qiydi, NG esa «Elementar» rejimida o'qiydi; ikkala guruh uchun o'quv mazmuni bir xil.
5. Nazorat kesimi natijalari kiritiladi. Shundan so'ng Excel hisobot va chop etiladigan sahifa dissertatsiya ilovasi sifatida olinadi.

---

## 4. Ilmiy yangilik bo'yicha takliflar (muallif tahririga)

1. **Individual ta'lim traektoriyasini qurishning gibrid modeli.** Model Bayes bilim kuzatuvi, darajali unutish modeli va neyron tarmoq
   bashoratini bilim grafi orqali birlashtiradi. Model pedagogika va psixologiya fanlari bo'yicha o'zbek tilidagi elektron kurslar uchun ishlab chiqilgan.
2. **Yaqin rivojlanish zonasining miqdoriy mezoni.** Mezon — U(e) foydalilik funksiyasi. U Vygotskiy konsepsiyasini «85% qoidasi»,
   mavzu qiyinligi va tayanch mavzu ustuvorligi bilan birlashtiradi. Shu funksiya asosida mavzuni o'tkazib yuborish, qiyinroq mavzuga o'tish
   va qayta o'zlashtirish qoidalari ishlab chiqilgan.
3. **IRT asosidagi adaptiv testni milliy baholash shkalasi bilan integratsiya qilish.** Ball θ̂ dan test xarakteristik funksiyasi orqali
   hisoblanadi va besh ballik shkalaga o'tkaziladi. Savollar to'plangan javoblar asosida kalibrlanadi.
4. **Tajriba-sinov ishlarini to'liq raqamlashtirish.** Ma'lumot ta'lim platformasidan to'g'ridan-to'g'ri olinadi, anonimlashtiriladi va
   statistik mezonlar avtomatik tanlanadi.

Bu takliflar ilmiy rahbar bilan muhokama qilinishi va adabiyotlar tahlili bilan asoslanishi kerak.

## 5. Cheklovlar va keyingi ishlar

* BKT parametrlari standart qiymatlarda olingan. Real ma'lumot to'plangach, ularni har bir kurs uchun EM algoritmi yoki
  to'r bo'yicha qidiruv (grid search) bilan baholash tavsiya etiladi.
* Mavzu testlarida savollar soni kam (1–2 ta). Shuning uchun P(L) faqat takroriy mashqlardan keyin mahorat chegarasiga yetadi.
  Har bir mavzuga 3–5 ta savol qo'shish tavsiya etiladi.
* Neyron tarmoq kichik hajmdagi ma'lumotda o'qitiladi. Real tajribada kamida 100 nafar talaba va bir necha ming kuzatuv bo'lishi maqsadga muvofiq.
  Ishonchli xulosalar uchun kross-validatsiya natijalariga tayanish kerak.
* IRT kalibrlash uchun har bir savolga kamida 100–200 ta javob tavsiya qilinadi. 20 ta javob — tizimdagi texnik minimum.
* Bilim grafini fan ekspertlari tasdiqlashi kerak (ekspert baholash usuli bilan, masalan, Kendall konkordatsiya koeffitsienti orqali).
* Demo ma'lumotlar sintetik. Dissertatsiyada faqat real natijalar ishlatiladi.

## 6. Adabiyotlar

1. Corbett A. T., Anderson J. R. Knowledge tracing: Modeling the acquisition of procedural knowledge // User Modeling and User-Adapted Interaction. 1995. Vol. 4. P. 253–278.
2. Ebbinghaus H. Über das Gedächtnis. Leipzig, 1885.
3. Wixted J. T., Ebbesen E. B. On the form of forgetting // Psychological Science. 1991. Vol. 2(6). P. 409–415.
4. Ye J., Su J., Cao Y. A stochastic shortest path algorithm for optimizing spaced repetition scheduling // Proc. KDD. 2022.
5. Piech C. et al. Deep knowledge tracing // Advances in Neural Information Processing Systems. 2015.
6. Wilson R. C., Shenhav A., Straccia M., Cohen J. D. The Eighty Five Percent Rule for optimal learning // Nature Communications. 2019. Vol. 10. 4646.
7. Vygotsky L. S. Mind in Society: The Development of Higher Psychological Processes. Harvard University Press, 1978.
8. Lord F. M. Applications of Item Response Theory to Practical Testing Problems. Hillsdale: Erlbaum, 1980.
9. Lord F. M., Novick M. R. Statistical Theories of Mental Test Scores. Addison-Wesley, 1968.
10. Bock R. D., Mislevy R. J. Adaptive EAP estimation of ability in a microcomputer environment // Applied Psychological Measurement. 1982. Vol. 6(4). P. 431–444.
11. Kingsbury G. G., Zara A. R. Procedures for selecting items for computerized adaptive tests // Applied Measurement in Education. 1989. Vol. 2(4). P. 359–375.
12. Wright B. D., Stone M. H. Best Test Design. Chicago: MESA Press, 1979.
13. Cohen L. Approximate expressions for parameter estimates in the Rasch model // British Journal of Mathematical and Statistical Psychology. 1979. Vol. 32. P. 113–120.
14. Kingma D. P., Ba J. Adam: A method for stochastic optimization // ICLR. 2015.
15. Glorot X., Bengio Y. Understanding the difficulty of training deep feedforward neural networks // AISTATS. 2010.
16. Breiman L. Random forests // Machine Learning. 2001. Vol. 45. P. 5–32.
17. Welch B. L. The generalization of «Student's» problem when several different population variances are involved // Biometrika. 1947. Vol. 34. P. 28–35.
18. Mann H. B., Whitney D. R. On a test of whether one of two random variables is stochastically larger than the other // Annals of Mathematical Statistics. 1947. Vol. 18. P. 50–60.
19. Brown M. B., Forsythe A. B. Robust tests for the equality of variances // JASA. 1974. Vol. 69. P. 364–367.
20. Cohen J. Statistical Power Analysis for the Behavioral Sciences. 2nd ed. Hillsdale: Erlbaum, 1988.
21. Hedges L. V., Olkin I. Statistical Methods for Meta-Analysis. Academic Press, 1985.
22. Hake R. R. Interactive-engagement versus traditional methods // American Journal of Physics. 1998. Vol. 66(1). P. 64–74.
23. Birnbaum A. Some latent trait models and their use in inferring an examinee's ability // Lord F. M., Novick M. R. Statistical Theories of Mental Test Scores. 1968.


---

## 5.1 versiyadagi tuzatishlar (mustaqil audit natijasida)

1. **Xotira barqarorligi bir test ichida sun'iy oshmaydi.** Ilgari 5 ta javob bir xil vaqtda ketma-ket kuzatuv sifatida qayta ishlanib, har bir to'g'ri
   javobda $S$ ~1,24 marta oshardi (bitta testda $3 \to 7{,}1$ kun). Endi test **seans** sifatida qayta ishlanadi: unutish seans boshida bir marta,
   BKT har bir javob bo'yicha, barqarorlik esa seans uchun bir marta va faqat oldingi seansdan keyin vaqt o'tgan bo'lsa:
   $S' = S\,(1 + 0{,}8\,a\,\min(1, \Delta t / S))$ ($a$ — seans aniqligi, $a \ge 0{,}6$), aks holda $S' = \max(S_0, S/2)$.
2. **O'qitish–bashorat nomuvofiqligi (train–serve skew) bartaraf etildi.** Har bir test hodisasida savollar natijalari ketma-ketligi (`pattern`, masalan «10110»)
   saqlanadi; modelni qayta o'qitishda hodisalar aynan jonli ishdagi `observeSession` funksiyasi bilan qayta o'ynaladi.
3. **Validatsiya to'plami tasodifiy** (seed bilan takrorlanadigan) tanlanadi — ro'yxat boshidagi talabalar emas.
4. **IRT EAP log-ehtimollikda** hisoblanadi (log-sum-exp normallashtirish): $\log w_k = \log \varphi(\theta_k) + \sum_i \log P_i(\theta_k)^{u_i}(1-P_i)^{1-u_i}$,
   so'ng $w_k = e^{\log w_k - \max \log w}$ — savollar soni ko'p bo'lsa ham sonli underflow bo'lmaydi (1000 savolli test bilan tekshirilgan).
5. **Yagona baholash shkalasi:** 86–100 → 5, 71–85 → 4, 56–70 → 3, 0–55 → 2 (barcha modullar `src/lib/grading.js` orqali; chegaralar sozlamalarda).
6. **Neyron tarmoqni o'qitish** alohida oqimda (Worker Thread) bajariladi — server boshqa foydalanuvchilarga xizmat qilishda davom etadi.
