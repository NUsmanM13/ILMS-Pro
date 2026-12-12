'use strict';
/* Neyrotarmoq kurslari: muhim (essential) va qo'shimcha elementlar bilan */
const q = (text, o1, o2, o3, o4, correct, explanation = '') => ({ text, options: [o1, o2, o3, o4], correct, explanation });

module.exports = [
  {
    mode: 'neural',
    title: 'Ijtimoiy psixologiya va pedagogik muloqot',
    level: 'intermediate',
    description: "Muloqot tuzilishi, ijtimoiy idrok, guruh va liderlik, konfliktlarni boshqarish. Muhim tugunlar o'qituvchining kasbiy muloqot kompetensiyasini shakllantiradi.",
    modules: [
      {
        title: 'Muloqot psixologiyasi',
        elements: [
          {
            title: 'Muloqotning tuzilishi va funksiyalari',
            essential: true,
            content: `<h2>Muloqotning uch tomoni</h2>
<p>G.M. Andreyeva muloqotni uch o'zaro bog'liq tomon orqali tavsiflagan:</p>
<ul><li><strong>Kommunikativ</strong> — axborot almashinuvi</li><li><strong>Interaktiv</strong> — o'zaro ta'sir, harakatlarni tashkil etish</li><li><strong>Perseptiv</strong> — bir-birini idrok etish va tushunish</li></ul>
<h3>Pedagogik muloqot uslublari</h3>
<p>Hamkorlikka asoslangan, do'stona, masofa saqlovchi, qo'rqitishga asoslangan, xushomadgo'ylik. Eng samaralisi — <strong>birgalikdagi ijodiy faoliyatga qiziqishga asoslangan</strong> muloqot.</p>`,
            questions: [q("Andreyeva bo'yicha muloqotning bir-birini idrok etish tomoni qanday ataladi?", "Kommunikativ", "Interaktiv", "Perseptiv", "Refleksiv", 3)],
          },
          {
            title: 'Verbal va noverbal muloqot',
            essential: true,
            content: `<h2>So'z va so'zsiz vositalar</h2>
<p><strong>Verbal muloqot</strong> — nutq orqali. <strong>Noverbal muloqot</strong> — imo-ishora, mimika, nigoh, poza, ovoz ohangi, masofa va vaqt.</p>
<h3>Noverbal tizimlar</h3>
<ul><li><strong>Kinesika</strong> — imo-ishora, mimika, pantomimika</li><li><strong>Proksemika</strong> — makon va masofa (E. Xoll: intim, shaxsiy, ijtimoiy, ommaviy zonalar)</li><li><strong>Paralingvistika</strong> — tembr, temp, pauza, intonatsiya</li><li><strong>Vizual aloqa</strong> — nigoh</li></ul>
<p>O'qituvchi uchun xulosa: so'z va noverbal signallar bir-biriga mos bo'lishi ishonch uyg'otadi.</p>`,
            questions: [q("Muloqotda makon va masofadan foydalanishni o'rganuvchi soha qaysi?", "Kinesika", "Proksemika", "Paralingvistika", "Semantika", 2)],
          },
          {
            title: 'Ijtimoiy perseptsiya va atributsiya',
            essential: true,
            content: `<h2>Odamlarni qanday idrok etamiz?</h2>
<p><strong>Ijtimoiy perseptsiya</strong> — boshqa odamni idrok etish, tushunish va baholash jarayoni.</p>
<h3>Mexanizmlar</h3>
<ul><li><strong>Identifikatsiya</strong> — o'zini boshqaning o'rniga qo'yish</li><li><strong>Empatiya</strong> — boshqaning kechinmalarini his qilish</li><li><strong>Refleksiya</strong> — o'zining boshqalarga qanday ko'rinishini anglash</li><li><strong>Kauzal atributsiya</strong> — xulq sabablarini izohlash</li></ul>
<p><strong>Asosiy atributsiya xatosi</strong> — boshqalar xulqini vaziyat emas, shaxsiy sifatlar bilan izohlashga moyillik («kech qoldi — demak, mas'uliyatsiz»).</p>`,
            questions: [q("Boshqalar xulqini vaziyat emas, shaxsiy sifatlar bilan izohlashga moyillik nima deb ataladi?", "Empatiya", "Asosiy atributsiya xatosi", "Identifikatsiya", "Konformizm", 2)],
          },
          {
            title: 'Stereotiplar va birinchi taassurot (qo\'shimcha)',
            essential: false,
            content: `<h2>Idrok effektlari</h2>
<ul><li><strong>Gallo-effekt (oreol)</strong> — bitta ijobiy yoki salbiy sifat butun shaxsni baholashga ta'sir qiladi</li><li><strong>Birinchilik effekti</strong> — notanish odam haqida birinchi ma'lumot ko'proq ta'sir qiladi</li><li><strong>Yangilik effekti</strong> — tanish odam haqida oxirgi ma'lumot muhimroq</li><li><strong>Stereotip</strong> — guruh haqidagi soddalashtirilgan, barqaror tasavvur</li></ul>
<p>Pigmalion effekti (R. Rozental): o'qituvchining o'quvchiga nisbatan kutishlari uning natijalariga ta'sir qilishi mumkin. Shuning uchun har bir o'quvchiga yuqori va ijobiy kutish bilan qarash muhim.</p>`,
            questions: [q("O'qituvchi kutishlarining o'quvchi natijalariga ta'siri qanday effekt deb ataladi?", "Gallo-effekt", "Pigmalion effekti", "Birinchilik effekti", "Plasebo", 2)],
          },
        ],
      },
      {
        title: 'Guruh psixologiyasi',
        elements: [
          {
            title: 'Kichik guruh va jamoa',
            essential: true,
            content: `<h2>Guruh turlari</h2>
<ul><li><strong>Rasmiy va norasmiy</strong> guruhlar</li><li><strong>Referent guruh</strong> — shaxs o'z qadriyat va me'yorlarini unga mos qiladigan guruh</li><li><strong>Jamoa</strong> — umumiy ijtimoiy ahamiyatli maqsad va yuqori hamjihatlikka ega guruh</li></ul>
<h3>Guruh dinamikasi</h3>
<p>Guruh me'yorlari, rollar, hamjihatlik va guruhiy qaror qabul qilish. Sotsiometriya (J. Moreno) orqali guruhdagi «yulduzlar», «e'tibordan chetda qolganlar» va mikroguruhlar aniqlanadi.</p>`,
            questions: [q("Shaxs o'z qadriyat va me'yorlarini unga moslashtiradigan guruh qanday ataladi?", "Rasmiy guruh", "Referent guruh", "Shartli guruh", "Diffuz guruh", 2)],
          },
          {
            title: 'Liderlik va rahbarlik uslublari',
            essential: true,
            content: `<h2>K. Levin tadqiqotlari</h2>
<table><thead><tr><th>Uslub</th><th>Belgilari</th><th>Natija</th></tr></thead><tbody>
<tr><td>Avtoritar</td><td>Qarorlarni yakka qabul qiladi, buyruq, qattiq nazorat</td><td>Tez natija, ammo tashabbus past</td></tr>
<tr><td>Demokratik</td><td>Guruh bilan maslahatlashadi, mas'uliyatni taqsimlaydi</td><td>Yuqori motivatsiya va ijodkorlik</td></tr>
<tr><td>Liberal</td><td>Aralashmaydi, nazorat minimal</td><td>Tartibsizlik, past samaradorlik</td></tr></tbody></table>
<p><strong>Lider</strong> norasmiy munosabatlarda tabiiy ravishda paydo bo'ladi, <strong>rahbar</strong> esa rasmiy tayinlanadi. Samarali o'qituvchi vaziyatga qarab uslublarni uyg'unlashtiradi.</p>`,
            questions: [q("K. Levin tajribalarida qaysi uslub yuqori motivatsiya va ijodkorlik bilan bog'liq bo'lgan?", "Avtoritar", "Demokratik", "Liberal", "Byurokratik", 2)],
          },
          {
            title: 'Konformizm va itoatkorlik tajribalari (qo\'shimcha)',
            essential: false,
            content: `<h2>Guruh bosimi</h2>
<p><strong>S. Ash tajribasi (1951)</strong>: ishtirokchilar chiziqlar uzunligini taqqoslagan. «Soxta» ishtirokchilar ataylab noto'g'ri javob berganda, ko'plab haqiqiy ishtirokchilar ham kamida bir marta guruh fikriga qo'shilgan.</p>
<p><strong>S. Milgram tajribasi (1963)</strong>: ishtirokchilarning katta qismi «tajriba rahbari» talabi bilan boshqa odamga (aslida aktyorga) kuchli elektr zarbasi berayotganiga ishongan holda buyruqni bajarishda davom etgan.</p>
<p>Xulosa: vaziyat va obro' bosimi xulqqa kuchli ta'sir qiladi. Tanqidiy fikrlash va mustaqil fikr bildirishga o'rgatish tarbiyaning muhim vazifasi. Milgram tajribasi keyinchalik tadqiqot etikasi bo'yicha qizg'in bahslarga sabab bo'lgan.</p>`,
            questions: [q("Guruh fikriga bo'ysunish (konformizm) bo'yicha klassik tajribani kim o'tkazgan?", "S. Milgram", "S. Ash", "K. Levin", "J. Moreno", 2)],
          },
        ],
      },
      {
        title: 'Konfliktlar va psixologik iqlim',
        elements: [
          {
            title: 'Konflikt tuzilishi va turlari',
            essential: true,
            content: `<h2>Konflikt nima?</h2>
<p><strong>Konflikt</strong> — qarama-qarshi maqsad, qiziqish yoki qarashlarning to'qnashuvi. U har doim ham salbiy emas: konstruktiv konflikt muammoni ochib beradi va rivojlanishga turtki bo'ladi.</p>
<h3>Tuzilmasi</h3>
<p>Ishtirokchilar, predmet (nizo obyekti), konfliktli vaziyat, insident (turtki) va rivojlanish dinamikasi.</p>
<h3>Turlari</h3>
<ul><li>Ichki shaxsiy, shaxslararo, shaxs va guruh, guruhlararo</li><li>Pedagogik konfliktlar: faoliyat konfliktlari, xulq konfliktlari, munosabatlar konfliktlari</li></ul>`,
            questions: [q("Konfliktning boshlanishiga sabab bo'ladigan bevosita turtki nima deb ataladi?", "Predmet", "Insident", "Vaziyat", "Kompromiss", 2)],
          },
          {
            title: 'Konfliktda xulq strategiyalari',
            essential: true,
            content: `<h2>Tomas–Kilmenn modeli</h2>
<p>Strategiya ikki o'lchov bilan aniqlanadi: o'z manfaatiga e'tibor va boshqaning manfaatiga e'tibor.</p>
<ul><li><strong>Raqobat</strong> — o'z manfaati ustun</li><li><strong>Moslashish</strong> — boshqaning manfaati uchun yon berish</li><li><strong>Qochish</strong> — muammoni chetlab o'tish</li><li><strong>Murosa (kompromiss)</strong> — o'zaro yon berish</li><li><strong>Hamkorlik</strong> — ikki tomonni ham to'liq qanoatlantiradigan yechim izlash</li></ul>
<p>Pedagogik vaziyatda ko'pincha hamkorlik eng konstruktiv natija beradi. «Men-xabar» texnikasi: «Dars paytida gaplashilsa, <em>men</em> fikrimni jamlay olmayapman» — ayblovsiz his va ehtiyojni ifodalash.</p>`,
            questions: [q("Ikkala tomon manfaatlarini to'liq qanoatlantiruvchi yechim izlash qaysi strategiya?", "Murosa", "Hamkorlik", "Moslashish", "Raqobat", 2)],
          },
          {
            title: 'Pedagogik jamoada psixologik iqlim (qo\'shimcha)',
            essential: false,
            content: `<h2>Ijobiy iqlim belgilari</h2>
<ul><li>O'zaro ishonch va hurmat</li><li>Tanqid va fikr bildirish erkinligi</li><li>Muvaffaqiyatlarga birgalikda quvonish</li><li>Yangi a'zolarni qo'llab-quvvatlash (ustozlik)</li></ul>
<p>Sinfdagi psixologik iqlimga o'qituvchining muloqot uslubi, adolatli baholash va har bir o'quvchiga e'tibor kuchli ta'sir qiladi. Iqlimni o'rganish usullari: sotsiometriya, anketalar, kuzatish, «sinf kayfiyati» kabi tezkor metodikalar.</p>`,
            questions: [q("Quyidagilardan qaysi biri ijobiy psixologik iqlim belgisi?", "Qattiq raqobat va yashirin nizo", "O'zaro ishonch va fikr erkinligi", "Faqat rahbar qaror qabul qilishi", "Yangi a'zolarni chetlatish", 2)],
          },
        ],
      },
    ],
  },

  {
    mode: 'neural',
    title: 'Psixodiagnostika va psixologik maslahat',
    level: 'advanced',
    description: "Psixologik o'lchash asoslari, intellekt va shaxs diagnostikasi, kasbiy etika, maslahat jarayoni va o'qituvchining psixogigienasi.",
    modules: [
      {
        title: 'Psixodiagnostika asoslari',
        elements: [
          {
            title: 'Psixodiagnostika predmeti va tarixi',
            essential: true,
            content: `<h2>Psixodiagnostika</h2>
<p>Shaxsning individual-psixologik xususiyatlarini aniqlash va o'lchash metodlarini ishlab chiqadigan soha.</p>
<h3>Tarixiy bosqichlar</h3>
<ul><li><strong>F. Galton</strong> — individual farqlarni o'lchashga birinchi urinishlar</li><li><strong>J. Kettell</strong> — «aqliy test» atamasini kiritgan (1890)</li><li><strong>A. Bine va T. Simon</strong> — birinchi amaliy intellekt shkalasi (1905)</li><li><strong>V. Shtern</strong> — intellekt koeffitsiyenti (IQ) g'oyasi</li></ul>
<p>Metodlar guruhlari: testlar, so'rovnomalar, proyektiv metodikalar, kuzatish, suhbat, faoliyat mahsullarini tahlil qilish.</p>`,
            questions: [q("Birinchi amaliy intellekt shkalasi (1905) mualliflari kimlar?", "Galton va Kettell", "Bine va Simon", "Veksler va Ayzenk", "Rorshax va Myurrey", 2)],
          },
          {
            title: 'Test sifati: validlik va ishonchlilik',
            essential: true,
            content: `<h2>Psixometrik talablar</h2>
<table><thead><tr><th>Mezon</th><th>Ma'nosi</th></tr></thead><tbody>
<tr><td>Validlik</td><td>Test aynan o'lchashi kerak bo'lgan narsani o'lchaydimi</td></tr>
<tr><td>Ishonchlilik</td><td>Takroriy o'lchovlarda natijalar barqarorligi (test-retest, ichki muvofiqlik)</td></tr>
<tr><td>Standartlashtirish</td><td>Bir xil yo'riqnoma, sharoit va baholash tartibi</td></tr>
<tr><td>Normalar</td><td>Natijani reprezentativ tanlanma ko'rsatkichlari bilan taqqoslash</td></tr></tbody></table>
<p>Ichki muvofiqlik ko'pincha Kronbax alfa koeffitsiyenti bilan baholanadi. Ishonchli, ammo validligi past test barqaror, lekin «boshqa narsani» o'lchaydi.</p>`,
            questions: [q("Test aynan o'lchashi kerak bo'lgan xususiyatni o'lchashi qaysi mezon?", "Ishonchlilik", "Validlik", "Standartlashtirish", "Reprezentativlik", 2)],
          },
          {
            title: 'Intellekt diagnostikasi',
            essential: true,
            content: `<h2>Intellektni o'lchash</h2>
<p><strong>IQ</strong> — dastlab aqliy yoshning xronologik yoshga nisbati ×100 sifatida hisoblangan. Zamonaviy testlarda deviatsion IQ ishlatiladi: o'rtacha <strong>100</strong>, standart og'ish <strong>15</strong>.</p>
<h3>Mashhur metodikalar</h3>
<ul><li><strong>D. Veksler shkalalari</strong> (WISC — bolalar, WAIS — kattalar): verbal va noverbal subtestlar</li><li><strong>J. Raven progressiv matritsalari</strong> — noverbal, madaniyatdan nisbatan mustaqil test</li></ul>
<p>Muhim: IQ bitta ko'rsatkich, u shaxsning barcha imkoniyatlari, motivatsiyasi va ijodkorligini to'liq aks ettirmaydi.</p>`,
            questions: [q("Zamonaviy deviatsion IQ shkalasida o'rtacha qiymat va standart og'ish qancha?", "50 va 10", "100 va 15", "100 va 25", "120 va 20", 2)],
          },
          {
            title: 'Sotsiometriya (qo\'shimcha)',
            essential: false,
            content: `<h2>Guruhdagi munosabatlarni o'lchash</h2>
<p><strong>Sotsiometriya</strong> metodini J. Moreno ishlab chiqqan. Ishtirokchilar muayyan mezon bo'yicha («Kim bilan bir loyihada ishlashni xohlaysiz?») guruhdoshlarini tanlaydi.</p>
<h3>Natijalar</h3>
<ul><li><strong>Sotsiomatritsa</strong> va <strong>sotsiogramma</strong> (tanlovlar xaritasi)</li><li>Sotsiometrik maqom: «yulduz», ma'qul ko'rilgan, e'tibordan chetda qolgan, chetlatilgan</li><li>Guruh hamjihatligi indeksi</li></ul>
<p>Etik talab: natijalar maxfiy saqlanadi va o'quvchilarga e'lon qilinmaydi; ular faqat sinf jamoasi bilan ishlashni rejalashtirish uchun ishlatiladi.</p>`,
            questions: [q("Sotsiometriya natijalari bilan qanday ishlash kerak?", "Sinfga e'lon qilish", "Maxfiy saqlab, jamoa bilan ishlashda foydalanish", "Ota-onalarga tarqatish", "Baholashga qo'shish", 2)],
          },
        ],
      },
      {
        title: 'Shaxs diagnostikasi va etika',
        elements: [
          {
            title: 'Shaxs so\'rovnomalari',
            essential: true,
            content: `<h2>So'rovnomalar</h2>
<p>Shaxs so'rovnomalari standart savollar orqali shaxs xususiyatlarini o'lchaydi.</p>
<ul><li><strong>G. Ayzenk so'rovnomasi</strong> — ekstraversiya–introversiya va neyrotizm (emotsional barqarorlik) o'lchovlari</li><li><strong>«Katta beshlik»</strong> modeli — ochiqlik, vijdonlilik, ekstraversiya, xushmuomalalik, neyrotizm</li><li><strong>R. Kettell 16 omilli so'rovnomasi</strong></li></ul>
<p>Cheklovlar: ijtimoiy ma'qul javob berishga moyillik, o'z-o'zini noto'g'ri baholash. Shuning uchun ko'plab so'rovnomalarda «yolg'on shkalasi» mavjud.</p>`,
            questions: [q("«Katta beshlik» modeliga qaysi omil kirmaydi?", "Ekstraversiya", "Vijdonlilik", "Intellekt koeffitsiyenti", "Neyrotizm", 3)],
          },
          {
            title: 'Proyektiv metodikalar (qo\'shimcha)',
            essential: false,
            content: `<h2>Proyeksiya tamoyili</h2>
<p>Noaniq stimulni talqin qilganda inson o'z ichki kechinmalari, ehtiyojlari va nizolarini unga «proyeksiyalaydi».</p>
<ul><li><strong>Rorshax testi</strong> — siyoh dog'lari</li><li><strong>TAT</strong> (G. Myurrey) — rasmlar bo'yicha hikoya tuzish</li><li><strong>Rasm testlari</strong> — «Oila rasmi», «Mavjud bo'lmagan hayvon», «Uy–daraxt–odam»</li><li><strong>Tugallanmagan gaplar</strong></li></ul>
<p>Proyektiv metodikalar boy sifat ma'lumoti beradi, lekin talqin subyektivligi yuqori — ularni faqat malakali mutaxassis qo'llashi va boshqa metodlar bilan tekshirishi lozim.</p>`,
            questions: [q("Rasmlar bo'yicha hikoya tuzishga asoslangan proyektiv test qaysi?", "Rorshax testi", "TAT", "Raven matritsalari", "Ayzenk so'rovnomasi", 2)],
          },
          {
            title: 'Psixodiagnostika va maslahat etikasi',
            essential: true,
            content: `<h2>Kasbiy etika tamoyillari</h2>
<ul><li><strong>Ixtiyoriylik va xabardor rozilik</strong> — ishtirokchi (voyaga yetmaganlar uchun ota-ona) maqsaddan xabardor</li><li><strong>Konfidensiallik</strong> — natijalar uchinchi shaxslarga ruxsatsiz berilmaydi</li><li><strong>Zarar yetkazmaslik</strong> — natijalar yorliq yopishtirish uchun ishlatilmaydi</li><li><strong>Kompetentlik</strong> — mutaxassis faqat o'zi o'zlashtirgan metodikalarni qo'llaydi</li><li><strong>Ilmiy asoslanganlik</strong> — validligi tasdiqlangan metodikalardan foydalanish</li></ul>
<p>Natijalar mijozga tushunarli, qo'llab-quvvatlovchi shaklda yetkaziladi; diagnoz emas, rivojlanish uchun tavsiyalar beriladi.</p>`,
            questions: [q("Diagnostika natijalarini uchinchi shaxslarga ruxsatsiz bermaslik qaysi tamoyil?", "Kompetentlik", "Konfidensiallik", "Ilmiylik", "Ixtiyoriylik", 2)],
          },
        ],
      },
      {
        title: 'Psixologik maslahat va psixogigiena',
        elements: [
          {
            title: 'Psixologik maslahat asoslari',
            essential: true,
            content: `<h2>Maslahat jarayoni</h2>
<p>K. Rogers mijozga yo'naltirilgan yondashuvda samarali maslahatning uch shartini ajratgan:</p>
<ol><li><strong>Empatiya</strong> — mijoz dunyosini uning nuqtai nazaridan tushunish</li><li><strong>Shartsiz ijobiy qabul</strong> — baholamasdan hurmat qilish</li><li><strong>Kongruentlik</strong> — samimiylik, his va so'zning mosligi</li></ol>
<h3>Faol tinglash texnikalari</h3>
<p>Ochiq savollar, perefraz (mazmunni o'z so'zi bilan qaytarish), his-tuyg'ularni aks ettirish, umumlashtirish, pauza.</p>
<p>Bosqichlar: aloqa o'rnatish → muammoni aniqlash → muqobil yechimlar → reja → yakunlash.</p>`,
            questions: [q("K. Rogers bo'yicha samimiylik, his va so'zning mosligi qanday ataladi?", "Empatiya", "Kongruentlik", "Perefraz", "Transfer", 2)],
          },
          {
            title: 'Stress va kasbiy kuyish',
            essential: true,
            content: `<h2>Stress</h2>
<p>G. Selye umumiy adaptatsiya sindromining uch bosqichini ajratgan: <strong>xavotir (trevoga)</strong> → <strong>qarshilik</strong> → <strong>holdan toyish</strong>. Ijobiy stress — eustress, zararli stress — distress.</p>
<h3>Kasbiy kuyish (burnout)</h3>
<p>Atamani H. Freydenberger (1974) kiritgan. K. Maslach modeli bo'yicha uch komponent:</p>
<ul><li><strong>Emotsional holdan toyish</strong></li><li><strong>Depersonalizatsiya</strong> — odamlarga sovuq, rasmiy munosabat</li><li><strong>Kasbiy yutuqlarning pasayishi</strong> hissi</li></ul>
<p>Profilaktika: dam olish va ish muvozanati, ustozlik va hamkasblar ko'magi, refleksiya, o'z-o'zini boshqarish texnikalari.</p>`,
            questions: [
              q("Selye bo'yicha umumiy adaptatsiya sindromining oxirgi bosqichi qaysi?", "Xavotir", "Qarshilik", "Holdan toyish", "Moslashuv", 3),
              q("Maslach modelida odamlarga sovuq, rasmiy munosabat qanday ataladi?", "Depersonalizatsiya", "Empatiya", "Eustress", "Frustratsiya", 1),
            ],
          },
          {
            title: 'O\'quvchilar bilan psixoprofilaktik ish (qo\'shimcha)',
            essential: false,
            content: `<h2>Profilaktika yo'nalishlari</h2>
<ul><li>Maktabga va yangi bosqichga moslashuv (1, 5, 10-sinflar)</li><li>Imtihon xavotirini kamaytirish</li><li>Bulling (tazyiq)ning oldini olish</li><li>Raqamli gigiena va ekran vaqtini boshqarish</li><li>Kasbga yo'naltirish</li></ul>
<h3>Imtihon xavotiri uchun usullar</h3>
<p>Tayyorgarlikni bosqichlarga bo'lish, sinov imtihonlari, nafas mashqlari, ijobiy o'z-o'ziga nutq, yetarli uyqu. O'qituvchi tanqidni emas, muvaffaqiyat yo'lini ta'kidlashi lozim.</p>`,
            questions: [q("Quyidagilardan qaysi biri imtihon xavotirini kamaytirishga yordam beradi?", "Imtihon kechasi uxlamaslik", "Sinov imtihonlari va bosqichma-bosqich tayyorgarlik", "Natijani oldindan tanqid qilish", "Tayyorgarlikni oxirgi kunga qoldirish", 2)],
          },
        ],
      },
    ],
  },
];
