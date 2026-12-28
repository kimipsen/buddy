export const help = {
  panelTitle: 'Hjælp: {topic}',
  close: 'Luk hjælp',
  related: 'Se også:',
  allTopics: 'Alle hjælpeemner',
  page: {
    backLink: 'Tilbage til oversigt',
    eyebrow: 'Hjælp',
    title: 'Sådan virker Buddy',
    intro:
      'Alle hjælpeemner samlet ét sted. Knappen "?" øverst på en side åbner hjælpen til den side.',
    contentsLabel: 'Hjælpeemner',
    featuresOff:
      'Nogle dele af Buddy er slået fra for jeres familie, så deres sider og hjælp er udeladt. Den, der driver Buddy for jeres familie, kan slå dem til.',
    contact:
      'Virker noget ikke? Spørg den, der driver Buddy for jeres familie, eller se projektet på',
    repositoryLink: 'GitHub',
  },
  topics: {
    dashboard: {
      title: 'Dashboard',
      link: 'Fortsæt den guidede opsætning, hvis du ikke er færdig med den',
      sections: {
        overview: {
          title: 'Dagen på ét blik',
          body: 'Dashboardet viser familiens dag i dag: opgaver, begivenheder og dine børn, plus et kort for hver anden del af Buddy, som familien bruger, fx måltider, medicin eller afhentning. Hvert kort fører videre til sin egen side, når du har brug for mere. Har du sat den guidede opsætning på pause, kan du gøre den færdig med "Fortsæt opsætningen".',
        },
        tasks: {
          title: 'Sæt flueben ved dagens opgaver',
          body: '"Dagens opgaver" viser det, der forfalder i dag. Opgaver, hvis tidspunkt er passeret uden at de er udført, står under "Forsinket". Du kan markere en opgave som udført, hvis den er tildelt dig eller ingen. En rutine med trin viser, hvor mange af dem der er udført. "Dagens begivenheder" viser resten af dagens kalender.',
        },
        medicine: {
          title: 'Registrér medicindoser',
          body: 'Under "Dagens medicin" ser du hver dosis med tidspunkt. Tryk "Marker som taget", når barnet har fået den, eller "Spring over", hvis dosen udelades. Kom du til at trykke forkert? "Fortryd" sætter dosen tilbage. Vil du ændre selve medicinplanerne, så brug "Administrer medicin →".',
        },
        meals: {
          title: 'Dagens måltider',
          body: '"Dagens madplan" viser morgenmad, frokost, aftensmad og mellemmåltid, og "Planlæg måltider →" åbner madplanen.',
        },
        pickups: {
          title: 'Afhentning og aflevering',
          body: '"Dagens afhentning & aflevering" viser, hvem der afleverer og henter hvert barn, og du planlægger det med "Planlæg afhentning →".',
        },
        stars: {
          title: 'Stjerner',
          body: 'Kortet "Børn" viser de stjerner, hvert barn har samlet mod sine mål.',
        },
        printWeek: {
          title: 'Print ugen',
          body: 'Brug "Print ugeplan" til at printe den kommende uge med en af dine printskabeloner.',
        },
      },
    },
    calendar: {
      title: 'Kalendere',
      sections: {
        views: {
          title: 'Dag, uge og måned',
          body: 'Skift mellem "Dag", "Arbejdsuge", "Uge" og "Måned". "Uge" viser syv dage fra den dag, du står på, og "Arbejdsuge" viser mandag til fredag. Brug "I dag" og knapperne for forrige og næste til at bladre. I "Måned" vælger du en dag for at åbne den. Har du flere kalendere, kan du skjule eller vise hver enkelt under "Kalendere".',
        },
        ownership: {
          title: 'Hvem ejer en kalender',
          body: 'Alle kalendere hører til en gruppe; der findes ingen private kalendere. Gruppens kalendertilladelser bestemmer, hvad hvert medlem kan. Som udgangspunkt kan gruppens ejer redigere og styre kalenderen, administratorer kan redigere den, og medlemmer kan se den. Et barn ser begivenhederne og kun de opgaver, der er tildelt barnet. Du opretter kalendere under Kalendere i Indstillinger.',
        },
        addItem: {
          title: 'Tilføj en begivenhed eller opgave',
          body: 'En begivenhed optager tid, fx et tandlægebesøg. En opgave er noget, der skal gøres til et bestemt tidspunkt, og den kan markeres som udført. Du kan tilføje til alle kalendere, du kan redigere.',
          steps: {
            s1: 'Tryk "Ny opgave eller begivenhed" i kalenderen. På en telefon er det den runde +-knap over fanebjælken.',
            s2: 'Skriv en titel, og vælg gerne et ikon og en farve.',
            s3: 'Angiv start og slut, eller forfaldsdato og -tid for en opgave, eller slå "Hele dagen" til.',
            s4: 'Brug "Gentag", hvis den kommer igen. Ved en opgave vælger du under "Tildel til", hvem den er til.',
            s5: 'Tryk "Gem", eller "Gem og tilføj endnu en" for at tilføje flere i træk. "Annuller" går tilbage uden at gemme.',
          },
        },
        changeItems: {
          title: 'Ret, slet eller markér som udført',
          body: 'Hver begivenhed og opgave har "Rediger" og "Slet". Med "Rediger" ændrer du titel, ikon, farve og tidspunkter. "Slet" beder dig bekræfte først. Brug opgavens kontakt til at markere den som udført; for en gentaget opgave gælder det kun den dag. En rutine med trin kan kun slettes, og den viser hvert trin med sin egen kontakt.',
        },
        subscribe: {
          title: 'Abonnér fra en anden kalenderapp',
          body: 'Hver kalender har private links, du kan føje til Google Kalender, Apple Kalender eller Outlook. Du sætter det op én gang pr. kalender under "Kalendere" i Indstillinger, og alle medlemmer kan gøre det, uanset rolle. Du kan kun se og tilbagekalde dine egne links. Ejere vælger, hvad et link viser: "Alt" eller "Mine + ikke tildelt". Bidragydere og læsere får altid "Mine + ikke tildelt", som viser alle begivenheder samt de opgaver, der er tildelt dig, og opgaver uden tildelt person.',
          steps: {
            s1: 'På kalendersiden trykker du på "Abonnér på dine kalendere under Administrer kalendere". Det åbner "Kalendere" i Indstillinger.',
            s2: 'Tryk på "Abonnement" ud for kalenderen. Som ejer vælger du, hvad linket viser.',
            s3: 'Tryk på "Generer nyt link", og kopiér det med "Kopiér". Linket vises kun én gang.',
            s4: 'Indsæt linket i din kalenderapp som et kalenderabonnement. Tryk på "Tilbagekald" for at stoppe et link.',
          },
        },
      },
    },
    taskLibrary: {
      title: 'Opgavebibliotek',
      sections: {
        templates: {
          title: 'Rutiner som skabeloner',
          body: 'En opgaveskabelon er en rutine, du kan bruge igen og igen, fx at gøre sig klar til skole, delt op i trin i en fast rækkefølge. Hvert trin tager et bestemt antal minutter, og skabelonen viser den samlede tid. Hver skabelon hører til ét barn. Har du flere børn, vælger du først barnet øverst i listen.',
        },
        buildTemplate: {
          title: 'Byg en rutine',
          body: 'Hold trinnene korte og konkrete, så de er nemme at følge ét ad gangen.',
          steps: {
            s1: 'Skriv et "Skabelonnavn", vælg gerne et ikon og en farve, og tryk "Tilføj skabelon".',
            s2: 'Tryk "Rediger deltrin" på den nye skabelon.',
            s3: 'Skriv en "Deltrinstitel" for hvert trin, angiv minutterne, og tryk "Tilføj deltrin".',
            s4: 'Brug pilene op og ned til at ændre trinnenes rækkefølge.',
          },
        },
        schedule: {
          title: 'Sæt en rutine i kalenderen',
          body: 'Du planlægger en skabelon fra kalendersiden. Formularen viser, hvor lang tid rutinen tager, og hvornår den slutter, og hvert trin kommer i kalenderen på sit eget tidspunkt.',
          steps: {
            s1: 'Under "Tilføj en begivenhed eller opgave" vælger du "Opgave" og derefter "Fra skabelon".',
            s2: 'Vælg under "Tildel til" det barn, skabelonen hører til.',
            s3: 'Vælg rutinen under "Opgaveskabelon".',
            s4: 'Angiv "Forfaldsdato" og "Forfaldstid", hvor rutinen starter, og tryk "Tilføj til kalender".',
          },
        },
        packingLists: {
          title: 'Pakkelister',
          body: 'Vælg "Pakkeliste" i stedet for "Rutine" til en skoletaske eller en sportstaske. Tingene på listen har ingen minutter, og en ting kan gælde nogle dage, fx idrætstøj om tirsdagen. Med "Vis aftenen før fra" slået til ser dit barn morgendagens liste på sin forside fra det tidspunkt og kan pakke aftenen før. En færdigpakket liste giver én stjerne. Dit barn kan foreslå ting; du godkender eller afviser dem under listen ("Ikke nu"). "Kopiér til…" kopierer en rutine eller en pakkeliste til en søskende. Når du sætter en pakkeliste i kalenderen, hedder tidspunktet "Afgang kl.".',
        },
        archive: {
          title: 'Omdøb eller arkivér en rutine',
          body: 'Brug "Omdøb" til at ændre en skabelons navn, ikon eller farve. Når en rutine ikke bruges mere, trykker du "Arkiver". Den bliver stående i listen som "Arkiveret", men du kan ikke længere sætte den i kalenderen.',
        },
      },
    },
    mealPlans: {
      title: 'Madplaner',
      sections: {
        planWeek: {
          title: 'Planlæg ugens måltider',
          body: 'Dine måltider ligger i ét bibliotek, som alle dine børn deler, så du kun planlægger hver dag én gang. Under "Måltider" skriver du et navn og trykker "Tilføj måltid". Buddy siger til, hvis der allerede findes et lignende måltid. Med "Arkiver" fjerner du et måltid, du ikke laver mere. Børnene kan give måltider stjerner, og deres bedømmelser vises under hvert planlagt måltid.',
          steps: {
            s1: 'Under "Ugens plan" vælger du et måltid til morgenmad, frokost, aftensmad eller mellemmåltid på en dag.',
            s2: 'Træk et planlagt måltid for at flytte det eller bytte det med en anden dag.',
            s3: 'Brug "Næste uge →" og "← Forrige uge" til at planlægge længere frem.',
          },
        },
        aiAssistant: {
          title: 'Få AI-assistenten til at lave et udkast',
          body: 'Assistenten foreslår måltider fra jeres eget bibliotek. Den skal bruge en API-nøgle fra en AI-udbyder, som du tilføjer under Indstillinger i "AI-madplansassistent". Første gang læser du, hvad den deler, og trykker "Jeg forstår, fortsæt". Du kan begrænse den til måltider, børnene har bedømt, eller måltider serveret inden for de sidste 30, 60 eller 90 dage.',
          steps: {
            s1: 'Tryk "Planlæg med AI" på madplanssiden.',
            s2: 'Vælg datoer og måltider, og tryk "Start planlægning".',
            s3: 'Skriv med assistenten, til udkastet til planen ser rigtigt ud.',
            s4: 'Tryk "Tilføj til min madplan", eller "Kassér" for at droppe udkastet.',
          },
        },
        importPlans: {
          title: 'Importér ældre madplaner',
          body: 'Har du skrevet madplaner i en note eller et regneark, kan du hente dem ind. Indsæt teksten, eller upload en tekst- eller CSV-fil. Intet bliver gemt, før du har tjekket resultatet, og dage, du allerede har planlagt, beholdes. Under "Tidligere importer" fjerner "Fortryd" de importerede dage, som ingen har ændret siden.',
          steps: {
            s1: 'Tryk "Importér ældre madplaner" på madplanssiden.',
            s2: 'Indsæt din tekst eller upload en fil, og tryk "Vis import".',
            s3: 'Vælg for hver ret, om du vil bruge en eksisterende, oprette en ny eller springe den over.',
            s4: 'Tryk på importknappen, som viser, hvor mange dage der kommer med.',
          },
        },
        calendarLink: {
          title: 'Se måltiderne i din kalenderapp',
          body: 'Under "Kalenderabonnement" trykker du "Opret abonnementslink" for at få et privat link til madplanen. Kopiér det til din kalenderapp med det samme, for Buddy viser det kun én gang. Alle med linket kan se madplanen. Tryk "Tilbagekald" ud for et link, når det ikke længere skal virke.',
        },
      },
    },
    medicine: {
      title: 'Medicin',
      sections: {
        addSchedule: {
          title: 'Tilføj en medicinplan',
          body: 'En medicinplan siger, hvilken medicin dit barn tager, hvor meget, og på hvilke tidspunkter hver dag. Har du flere børn, vælger du først barnet. Lad slutdatoen stå tom, hvis medicinen er løbende.',
          steps: {
            s1: 'Skriv "Medicinnavn" og dosis, fx 5 ml.',
            s2: 'Vælg det første tidspunkt under "Doseringstidspunkter".',
            s3: 'Vælg en "Startdato" og eventuelt en "Slutdato (valgfri)".',
            s4: 'Tryk "Tilføj plan".',
          },
        },
        doseTimes: {
          title: 'Giv medicin flere gange om dagen',
          body: 'Tryk "+ Tilføj endnu et tidspunkt" for hvert ekstra tidspunkt på dagen, og "Fjern" for at slette et. Tidspunkterne gentages hver dag fra startdatoen til slutdatoen. Når medicinen ikke skal gives mere, trykker du "Stop" ud for planen og derefter "Bekræft".',
        },
        doseStatus: {
          title: 'Marker en dosis som taget eller sprunget over',
          body: 'Dagens doser står på oversigten under "Dagens medicin". Tryk "Marker som taget", når dit barn har fået dosen, eller "Spring over", hvis den blev droppet. Trykkede du forkert? "Fortryd" sætter dosen tilbage. Dit barn kan også selv markere sine doser på sin startside.',
        },
        effectNotes: {
          title: 'Notér, hvordan medicinen virker',
          body: 'Under "Hvordan gik det?" vurderer du én dag ad gangen: koncentration, ro, impulskontrol og humør samt eventuelle bivirkninger. Lad et område stå som "Ikke vurderet", hvis du ikke så det; "Ingen" betyder, at du holdt øje med en bivirkning, og at den ikke var der. Noten gemmer den medicin og dosis, dit barn fik den dag, så "Efter dosisperiode" kan vise, hvad der ændrede sig, da dosis gjorde. Kun forældre ser noterne. Brug "Udskriv" til at tage oversigten med til lægen.',
          steps: {
            s1: 'Åbn "Hvordan gik det? →" på medicinsiden eller under "Dagens medicin" på oversigten.',
            s2: 'Vælg dagen, vurdér det, du så, og tilføj hvornår virkningen aftog og en note, hvis du vil.',
            s3: 'Tryk "Gem dagen". Tryk "Åbn" ved en tidligere dag for at ændre den, eller "Ryd dagen" for at fjerne den.',
          },
        },
      },
    },
    sleepDiary: {
      title: 'Søvndagbog',
      sections: {
        logNight: {
          title: 'Registrér en nat',
          body: 'Dagbogen har én række pr. nat med de samme felter som søvnklinikkens skema. Alle felter er valgfrie. Buddy foreslår, hvor længe dit barn har sovet i alt ud fra tiderne, og du kan rette det. Vil du ændre en nat, trykker du "Redigér" i listen over nætter, eller "Ryd denne nat" for at fjerne den.',
          steps: {
            s1: 'Vælg datoen under "Natten efter".',
            s2: 'Udfyld sengetid, hvornår dit barn faldt i søvn, opvågninger og lure.',
            s3: 'Tryk "Gem nat".',
          },
        },
        hygieneNotes: {
          title: 'Skriv jeres søvnrutiner ned',
          body: 'Under "Søvnhygiejniske tiltag" noterer du de rutiner og ritualer, der gælder for hele dagbogen og ikke én nat, fx "ingen skærme efter kl. 19". Tryk "Gem noter". Lægen ser noterne sammen med nætterne.',
        },
        shareWithDoctor: {
          title: 'Del dagbogen med en læge',
          body: 'Med et delingslink kan en læge læse dagbogen uden at have en konto i Buddy. Lægen ser 14 dage ad gangen, altid med dine nyeste registreringer, og kan udskrive siden. Alle med linket kan læse den, så tryk "Tilbagekald" under "Aktive links", når I ikke har brug for den længere.',
          steps: {
            s1: 'Vælg under "Del med en læge", hvornår linket udløber, eller "Aldrig".',
            s2: 'Tryk "Opret link".',
            s3: 'Kopiér linket med det samme, for det vises kun én gang, og send det til lægen.',
          },
        },
        printDiary: {
          title: 'Udskriv dagbogen for en periode',
          body: 'Du kan udskrive dagbogen for en periode på op til 92 nætter, fx til søvnklinikken. Udskriften har én række pr. nat med de samme kolonner som klinikkens skema, hvem der havde nattevagten hver nat, hvis I bruger nattevagt, og jeres søvnhygiejniske tiltag. Kolonneoverskrifterne gentages på hver side.',
          steps: {
            s1: 'Gå under "Nætter" til de nætter, du vil have med, med "Forrige 14 nætter" eller "Næste 14 nætter", og tryk "Udskriv".',
            s2: 'Ret "Fra" og "Til" for at udskrive en længere eller kortere periode.',
            s3: 'Tryk "Udskriv", og vælg en printer, eller gem som PDF.',
          },
        },
      },
    },
    feelings: {
      title: 'Følelser',
      sections: {
        childCheckIn: {
          title: 'Sådan mærker dit barn efter',
          body: 'Dit barns startside har et kort, "Hvordan har du det?", med fire knapper: hver med en farve, et ansigt og et ord. Blå er langsom (træt, ked af det), grøn er klar (rolig, okay), gul er oppe at køre (bekymret, urolig), og rød er for meget (vred, overvældet). Der er ikke noget rigtigt svar. Dit barn ser kun sine egne registreringer fra i dag, og kortet fortæller, at du kan se dem. Et forkert tryk kan fortrydes i 10 minutter.',
          steps: {
            s1: 'Dit barn trykker på den farve eller det ansigt, der passer.',
            s2: 'Hvis barnet vil, vælger det op til tre ord, fx "bekymret" eller "skolen", eller skriver en kort note.',
            s3: 'Barnet trykker "Færdig". Det kan mærke efter igen når som helst.',
          },
        },
        trend: {
          title: 'Se udviklingen og registrér, hvad du så',
          body: 'Visningen med 14 dage viser hver dags registreringer på en linje fra morgen til aften, sammen med den medicin, dit barn har taget, og hvor længe barnet sov natten før. Udfyldte mærker er dit barns egne registreringer; mærker med omrids er en voksens observationer. Vælg en dag for at se dens registreringer, redigere eller fjerne dine observationer eller fjerne en registrering, dit barn ikke mente (den kan ikke redigeres). Under "Registrér en observation" noterer du, hvordan dit barn virkede, nu eller tidligere. Visningen med 8 uger tæller farverne pr. uge.',
        },
        settings: {
          title: 'Påmindelser og kun ansigter',
          body: 'Under "Indstillinger" vælger du op til fire tidspunkter for påmindelser. Fra hvert tidspunkt lyser kortet på dit barns startside op, indtil barnet har mærket efter; en glemt påmindelse lukker bare, når den næste kommer. Slå "Kun ansigter" til for et barn, der ikke kan læse endnu: Knapperne viser så kun ansigterne, og intet andet ændres.',
        },
        shareWithDoctor: {
          title: 'Del registreringerne med en læge',
          body: 'Med et delingslink kan en læge læse 14 dages registreringer ad gangen, også noterne, uden en konto i Buddy, og udskrive siden. Alle med linket kan læse dem, så tryk "Tilbagekald" under "Aktive links", når I ikke har brug for det længere. Søvndagbogen har sit eget link, hvis lægen også skal se den.',
          steps: {
            s1: 'Vælg under "Del med en læge", hvornår linket udløber, eller "Aldrig".',
            s2: 'Tryk "Opret link".',
            s3: 'Kopiér linket med det samme, for det vises kun én gang, og send det til lægen.',
          },
        },
      },
    },
    transitionWarnings: {
      title: 'Varsel før skift',
      sections: {
        turnOn: {
          title: 'Slå varsel til for et barn',
          body: 'Varsel er slået fra for hvert barn, indtil en voksen slår det til, fordi nogle børn bliver stressede af en nedtælling i stedet for hjulpet. Når det er slået til, ser barnet en nedtælling på alle Buddy-sider før aftaler, opgaver, rutiner, pakkelister og afhentninger med et tidspunkt, for eksempel "Om 5 minutter: fodbold". En pakkeliste tæller ned til sit "Afgang kl."-tidspunkt. Barnet kan trykke "Okay" for at skjule ét varsel; det næste kommer stadig.',
          steps: {
            s1: 'Vælg barnet øverst på siden.',
            s2: 'Slå "Varsl … før skift" til. Buddy foreslår 15, 5 og 1 minut før, for alle slags.',
            s3: 'Ret tidspunkter, slags eller stille tid, hvis du vil, og tryk "Gem".',
          },
        },
        exceptions: {
          title: 'Undtagelser for én aftale eller opgave',
          body: 'Under "Undtagelser" kan du give én aftale eller opgave sine egne tidspunkter, for eksempel 30 minutter før fodbold på grund af tøjet, eller slet intet varsel. En undtagelse gælder hver gang, den gentages. Den gælder kun, mens varsel er slået til for barnet.',
        },
        quietHours: {
          title: 'Stille tid og hvad barnet ser',
          body: 'I stille tid vises ingen varsler, og et varsel, der ville være vist da, vises ikke senere. Nedtællingen bruger barnets egen tidszone. Den vises kun, mens Buddy er åben på barnets enhed; der er ingen lyd.',
        },
      },
    },
    firstThen: {
      title: 'Først – Så',
      sections: {
        setBoard: {
          title: 'Lav en tavle',
          body: 'En Først – Så-tavle er to kort: først noget, dit barn synes er svært, så noget, de glæder sig til, fx "Først lektier, så iPad". Gør det første kort kort og konkret, og vælg et andet kort, som dit barn rigtig gerne vil. Dit barn ser én tavle ad gangen.',
          steps: {
            s1: 'Vælg barnet øverst på siden.',
            s2: 'Under "Ny tavle" vælger du det første kort blandt kort, der er brugt før, dagens opgaver eller forslagene, eller du skriver en titel og en emoji.',
            s3: 'Vælg det andet kort på samme måde og, hvis det er skærmtid, hvor længe det varer.',
            s4: 'Tryk på "Vis til …". En ny tavle erstatter den nuværende.',
          },
        },
        childSide: {
          title: 'Det ser dit barn',
          body: 'Et kort øverst på dit barns forside åbner tavlen. Dit barn trykker "Færdig!" på det første kort, og det andet kort åbner med det samme, med en nedtælling, når det har en længde, og visuelle timere er slået til for barnet. "Ikke færdig endnu" fortryder et fejltryk. At krydse det første kort af fuldfører ikke en opgave i kalenderen og giver ingen stjerner. Dit barns enhed kigger efter en ny tavle cirka én gang i minuttet.',
        },
        endBoard: {
          title: 'Afslut en tavle',
          body: 'Dit barn trykker "Helt færdig", når de er færdige, eller du trykker "Afslut tavlen". Når tiden er gået, viser tavlen "Tiden er gået" og venter på en voksen. En tavle fra i går er skjult for dit barn, og du kan afslutte den her.',
        },
      },
    },
    visitSummaries: {
      title: 'Lægebesøg',
      link: 'Åbn besøgsoversigterne',
      sections: {
        prepare: {
          title: 'Forbered en besøgsoversigt',
          body: 'En besøgsoversigt er én rapport for en periode, du vælger, for eksempel de fire uger siden sidste aftale. Buddy fylder den ud med det, du allerede har registreret; du skriver kun dine egne spørgsmål.',
          steps: {
            s1: 'Tryk på "Ny oversigt".',
            s2: 'Giv den en titel og, hvis du kender den, datoen for besøget.',
            s3: 'Vælg perioden, og hvilke dele rapporten viser: medicin, søvn og følelser.',
            s4: 'Skriv hvad der har ændret sig, og hvad du vil spørge om, og tryk på "Gem oversigt".',
          },
        },
        whatItShows: {
          title: 'Det viser rapporten',
          body: 'Et overblik med én række pr. uge, derefter de doser, der er taget og sprunget over (også for medicin, der blev stoppet i perioden), virkningsnoterne pr. dosis, søvngennemsnit og følelserne fordelt over dagen. Noter, dit barn selv har skrevet, kommer aldrig med. Rapporten viser altid dine nyeste registreringer, så en nat, du retter senere, også er rettet i rapporten.',
        },
        share: {
          title: 'Udskriv den eller del den med lægen',
          body: 'Tryk på "Udskriv" for en A4-udskrift. Et delingslink lader lægen læse rapporten uden en Buddy-konto, for præcis den periode, du valgte. Når oversigten slettes, holder alle dens links op med at virke.',
          steps: {
            s1: 'Under "Del med lægen" vælger du, hvornår linket udløber.',
            s2: 'Tryk på "Opret link".',
            s3: 'Kopiér linket med det samme, for det vises kun én gang, og send det til klinikken.',
          },
        },
      },
    },
    houseRules: {
      title: 'Husregler',
      sections: {
        whereRulesLive: {
          title: 'Husstandens regler og personlige regler',
          body: 'Husstandens regler hører til en gruppe og gælder for alle børn i den, fx "Ingen telefoner ved middagsbordet". Personlige regler hører til ét barn. Et barn, der bor i to hjem, ser reglerne fra begge, hver under gruppens navn. Gruppens ejer og administratorer skriver dens regler; enhver værge for et barn skriver barnets personlige regler. Andre medlemmer af gruppen kan læse reglerne.',
        },
        writeRule: {
          title: 'Skriv en regel',
          body: 'Hold hver regel kort, med en titel og om nødvendigt detaljerne. Detaljerne kan bruge markdown: fed tekst, punkt- eller nummererede lister, afkrydsningsfelter, tabeller og links. Tryk på "Forhåndsvisning" for at se, hvordan den kommer til at se ud. Brug pilene til at ændre rækkefølgen. En ny regel og hver ændring af en regel er en kladde, som kun du og de andre voksne, der styrer reglerne, kan se, indtil du offentliggør den.',
          steps: {
            s1: 'Vælg husstanden eller barnet under "Regler for".',
            s2: 'Tryk på "Tilføj regel", og skriv en titel og reglen.',
            s3: 'Tryk på "Gem kladde". Kom tilbage og ret den, så tit du vil.',
            s4: 'Når den er klar, så tryk på "Offentliggør" ved reglen eller på "Offentliggør alle" for at offentliggøre alle kladder på én gang. "Gem og offentliggør" i editoren gør begge dele på én gang.',
          },
        },
        reading: {
          title: 'Når dine børn har læst en regel',
          body: 'Dine børn ser deres regler på deres forside og trykker "Jeg har læst den" ved hver regel. Under hver regel kan du se, hvem der har læst den. Når du offentliggør en ændring af en regel, bliver børnene bedt om at læse den igen, medmindre du har markeret ændringen som en lille rettelse. Indtil da ser de stadig den version, de kender, og "Kassér ændringer" fjerner din kladde igen. Har du et barn, der ikke kan læse endnu, så gå reglen igennem sammen, og tryk på "Læs den med" og barnets navn.',
        },
        print: {
          title: 'Udskriv reglerne',
          body: 'Tryk på "Udskriv" for at få reglerne på en A4-side til køleskabet. For et barn indeholder udskriften barnets personlige regler og reglerne fra alle husstande, barnet hører til.',
        },
      },
    },
    progress: {
      title: 'Point',
      sections: {
        earnStars: {
          title: 'Sådan tjener dit barn stjerner',
          body: 'Dit barn får en stjerne, hver gang en opgave, der er tildelt barnet, bliver markeret som klar. Har opgaven deltrin, giver hvert deltrin, barnet krydser af, en stjerne. Markeres opgaven som ikke klar igen, forsvinder stjernen. Dit barn kan se sine stjerner og sit næste mål på sin startside.',
        },
        rewards: {
          title: 'Belønninger, dit barn kan bede om',
          body: 'Belønninger er ting, dit barn kan bruge stjerner på, fx ekstra skærmtid. Dit barn beder om en via "Brug dine stjerner" på sin startside, og anmodningen venter på dig; stjernerne bliver først brugt, når du godkender den. At bruge stjerner flytter aldrig dit barn tilbage i forhold til målene. Når en anmodning venter, står det på kortet Børn på din oversigt.',
          steps: {
            s1: 'Vælg barnet, hvis du har flere.',
            s2: 'Under "Belønningsliste" trykker du "+ Tilføj en belønning" og skriver et ikon, et navn og hvor mange stjerner den koster.',
            s3: 'Tryk "Gem belønninger".',
            s4: 'Under "Venter på dig" trykker du "Godkend" eller "Afvis", når dit barn beder om en.',
          },
        },
        goalPosts: {
          title: 'Sæt dit barns mål',
          body: 'Mål er de antal stjerner, dit barn arbejder hen imod, hver med et ikon og en valgfri etiket. Indtil du ændrer dem, bruger Buddy 5, 10, 25, 50 og 100 stjerner. Hvert mål skal kræve flere stjerner end det forrige.',
          steps: {
            s1: 'Vælg barnet, hvis du har flere.',
            s2: 'Skriv "Stjerner nødvendige" og et ikon for hvert mål.',
            s3: 'Tryk "+ Tilføj endnu et mål" for flere, eller "Fjern" for at slette et.',
            s4: 'Tryk "Gem mål".',
          },
        },
        milestones: {
          title: 'Når et mål er nået',
          body: 'Når dit barns stjerner når et mål, låser barnet det op, og målets ikon vises på barnets startside. Målene slipper aldrig op: Når dit barn er forbi det sidste, dukker der nye mål op med flere stjerner, som genbruger dine ikoner.',
        },
      },
    },
    flashCards: {
      title: 'Flashcards',
      sections: {
        makeSets: {
          title: 'Lav et sæt kort',
          body: 'Et sæt er en bunke flashcards. Et regnesæt laver sine kort ud fra en regel, som plus op til 20 eller 7-tabellen. Et tekstsæt har de spørgsmål og svar, du selv skriver, op til 200 kort.',
          steps: {
            s1: 'Åbn fanen "Kortsæt" og tryk på "Nyt sæt".',
            s2: 'Vælg slags sæt og giv det et navn. Til et regnesæt vælger du slags regnestykke og tallet; eksempelkortet viser, hvordan et kort ser ud.',
            s3: 'Tryk på "Gem sæt".',
            s4: 'Til et tekstsæt tilføjer du hvert kort med et spørgsmål og et svar.',
          },
        },
        chooseForChild: {
          title: 'Vælg, hvad et barn må spille',
          body: 'Et barn ser kun de sæt, du slår til for dem. Hvert sæt har spillængder: hvor mange kort et spil har, og hvor mange stjerner det giver. Hvis et spil har flere kort, end sættet har forskellige kort, gentages kortene, og Buddy fortæller dig det.',
          steps: {
            s1: 'Åbn fanen "Pr. barn" og vælg barnet, hvis du har flere.',
            s2: 'Under "Tilgængelige sæt" angiver du de spillængder, du vil have.',
            s3: 'Tryk på "Slå til".',
            s4: 'For at ændre spillængderne senere retter du dem og trykker på "Gem spillængder". Tryk på "Slå fra" for at fjerne sættet.',
          },
        },
        history: {
          title: 'Færdige spil',
          body: 'Listen nederst på fanen "Pr. barn" viser de spil, dit barn har gjort færdige, nyeste først, med hvor mange kort de kunne første gang, og de optjente stjerner.',
        },
      },
    },
    pickup: {
      title: 'Afhentning og aflevering',
      sections: {
        planSlot: {
          title: 'Planlæg en afhentning eller aflevering',
          body: 'Planen viser de næste syv dage fra i dag, med en "Aflevering" og en "Afhentning" for hver dag. Har du flere børn, vælger du først barnet øverst. Alle barnets voksne kan ændre planen.',
          steps: {
            s1: 'Klik på "Ikke planlagt" ud for den dag og tid, du vil planlægge.',
            s2: 'Vælg, hvem der tager sig af det.',
            s3: 'Tilføj et tidspunkt og noter, hvis du vil.',
            s4: 'Klik på "Gem".',
          },
        },
        whoTakesCare: {
          title: 'Vælg, hvem der tager sig af det',
          body: '"En voksen" er en af barnets voksne. "En søskende" er et af dine andre børn. "Går selv" betyder, at barnet klarer turen uden en voksen. Til "Legeaftale" skal du skrive, hvem der er vært, mens sted og kontaktoplysninger er valgfrie.',
        },
        babysitter: {
          title: 'Vælg en babysitter',
          body: 'Med "Babysitter" vælger du en, som du eller barnets andre voksne har gemt på listen over babysittere.',
        },
        changeOrClear: {
          title: 'Ret eller ryd en plan',
          body: 'Klik på en planlagt tid for at ændre den, eller klik på "Ryd" under den for at sætte den tilbage til "Ikke planlagt". "Ikke planlagt" betyder, at ingen har besluttet noget endnu, mens "Går selv" er et bevidst valg om, at barnet ikke skal følges den dag.',
        },
        whereItShows: {
          title: 'Hvor planen bliver vist',
          body: 'Dagens plan står på din oversigt under "Dagens afhentning & aflevering". Dit barn ser dagens afhentning og aflevering på sin egen forside, også en babysitters navn, men aldrig kontaktoplysningerne.',
        },
        onPrint: {
          title: 'På den printede ugeplan',
          body: 'En printskabelon kan tage planen med på den printede ugeplan som en række med "Aflevere / hente".',
        },
      },
    },
    babysitters: {
      title: 'Babysittere',
      sections: {
        addBabysitter: {
          title: 'Gem en babysitter',
          body: 'Gem de babysittere og barnepiger, der henter eller afleverer dine børn, én gang, så kan du vælge dem, hver gang du planlægger en afhentning. Kontaktoplysninger som telefon eller e-mail er valgfrie.',
          steps: {
            s1: 'Skriv babysitterens "Navn".',
            s2: 'Tilføj "Kontaktoplysninger (valgfrit)", hvis du vil.',
            s3: 'Klik på "Tilføj babysitter".',
          },
        },
        useInPickups: {
          title: 'Brug en babysitter i afhentningsplanen',
          body: 'Vælg "Babysitter" i afhentningsplanen, og vælg et navn. Listen rummer de babysittere, som alle barnets voksne har gemt, så du kan bruge din medforælders babysittere, og de kan bruge dine. Dit barn ser babysitterens navn, men aldrig kontaktoplysningerne. I en printskabelon kan du give hver babysitter en navnefarve.',
        },
        editOrRemove: {
          title: 'Ret eller fjern en babysitter',
          body: 'Klik på "Rediger" for at ændre navn eller kontaktoplysninger, eller på "Fjern" for at tage en person af listen. Du kan kun ændre din egen liste. En fjernet babysitter kan ikke vælges til nye afhentninger, men allerede planlagte beholder navnet. Vil du ændre sådan en afhentning, skal du vælge en anden.',
        },
      },
    },
    nightDuty: {
      title: 'Nattevagt',
      sections: {
        fixedSchedule: {
          title: 'Lav den faste plan',
          body: 'Den faste plan siger, hvem der har hver nat: hvem der putter barnet, står op i nattens løb, eller hvor barnet sover. En nat går fra aftenen til næste morgen. Hvis jeres uger skifter, fx mellem to hjem, så lad planen gentage sig hver 2. til 4. uge. En note som "Skærmaften" kan stå på enhver nat, med eller uden en person.',
          steps: {
            s1: 'Vælg barnet øverst, hvis du har flere.',
            s2: 'Under "Gentages hver" vælger du, hvor mange uger planen varer, og med "Denne uge er" siger du, hvilken uge det er nu.',
            s3: 'Vælg hvem der har hver nat, og skriv eventuelle noter.',
            s4: 'Vælg datoen under "Gælder fra", og klik på "Gem plan".',
          },
        },
        changeANight: {
          title: 'Ændr en enkelt nat',
          body: 'Klik på "Ændr" ved en nat for at vælge en anden, en babysitter, en overnatning eller "Intet planlagt". Ændringen går forud for den faste plan, kun for den nat, og er markeret "Ændret". Klik på "Fortryd" eller "Tilbage til den faste plan" for at følge planen igen. En ny fast plan fra en dato ændrer aldrig nætterne før den.',
        },
        switchNights: {
          title: 'Byt to nætter',
          body: 'Når to voksne bytter nætter, så byt dem på én gang. Hver nat beholder sin egen note, så en skærmaften bliver på sin dag.',
          steps: {
            s1: 'Klik på "Byt to nætter".',
            s2: 'Vælg de to nætter.',
            s3: 'Klik på byt-knappen for at gemme begge.',
          },
        },
        whereItShows: {
          title: 'Hvor det vises',
          body: 'Dit barn ser aftenens plan og note på et "I nat"-kort i sin app. En "Nattevagt"-række i en printskabelon sætter ugens nætter på den printede ugeplan. Alle barnets voksne kan se og ændre planen.',
        },
      },
    },
    workLocations: {
      title: 'Arbejdssteder',
      sections: {
        addLocations: {
          title: 'Tilføj de steder, du arbejder',
          body: 'Tilføj hvert sted, du arbejder, fx et kontor eller en anden by, med et ikon, et navn og en farve. Navnene skal være forskellige. Kun du og dine børns andre forældre kan se dine arbejdssteder. Børnene ser dem aldrig.',
          steps: {
            s1: 'Vælg et "Ikon".',
            s2: 'Skriv et "Navn", fx Kontoret.',
            s3: 'Vælg en farve.',
            s4: 'Klik på "Tilføj sted".',
          },
        },
        weeklyPattern: {
          title: 'Lav din faste uge',
          body: 'Ugemønsteret viser, hvor du plejer at være på hver ugedag. Skifter dine uger, fx kontoret den ene uge og hjemme den næste, kan mønsteret gentages hver 2. til 4. uge. Ugerne hedder A, B og så videre og gentages i rækkefølge.',
          steps: {
            s1: 'Vælg under "Gentages hver", hvor mange uger mønsteret varer.',
            s2: 'Varer det mere end én uge, så vælg under "Denne uge er", hvilken uge vi er i nu.',
            s3: 'Vælg et sted for hver dag, du arbejder.',
            s4: 'Klik på "Gem mønster".',
          },
        },
        exceptions: {
          title: 'Ændr en enkelt dag eller en ferie',
          body: 'Under "Undtagelser" vælger du et sted eller "Fri" for en dag. Ændringen gemmes med det samme og går forud for mønsteret. Vælg "Følg mønster" for at fortryde den. Brug "Tidligere" og "Senere" til at skifte uge. Til en ferie bruger du "Vælg en periode" med "Fra" og "Til" og klikker på "Anvend". En periode kan højst være en måned.',
        },
        whyItMatters: {
          title: 'Hvad det bruges til',
          body: 'Dine arbejdssteder udfylder den ugeplan, du printer. En "Arbejdssted"-række i en printskabelon viser, hvor en forælder er hver dag, eller markerer de dage, hvor forælderen er på et bestemt sted. De vises ikke i kalenderen, i afhentningsplanen eller i dit barns app.',
        },
      },
    },
    print: {
      title: 'Print ugeplan',
      sections: {
        printWeekPlan: {
          title: 'Print en ugeplan',
          body: 'En ugeplan dækker syv dage fra den første dag, du vælger, på A4 eller A3 i liggende format, som skabelonen angiver. På forhåndsvisningen kan du stadig ændre "Første dag" og slå "Medtag deltrin" til. Appen husker den skabelon, du sidst brugte på denne enhed.',
          steps: {
            s1: 'Vælg en "Skabelon" under "Hurtig print".',
            s2: 'Vælg "Første dag".',
            s3: 'Klik på "Vis".',
            s4: 'Klik på "Print".',
          },
        },
        createTemplate: {
          title: 'Opret og del en skabelon',
          body: 'En skabelon er et gemt layout, du kan printe igen hver uge. Vælg "Kun mig" for at beholde den selv, eller vælg en gruppe, så alle voksne i gruppen kan bruge og ændre den. På listen står gruppens navn efter navnet på en delt skabelon.',
          steps: {
            s1: 'Skriv et "Navn" under "Ny skabelon".',
            s2: 'Vælg "Kun mig" eller en gruppe under "Hvem kan bruge den".',
            s3: 'Klik på "Opret skabelon" for at åbne den i redigeringen.',
          },
        },
        templateRows: {
          title: 'Vælg, hvad planen viser',
          body: 'Vælg "Papir", hvilken dag planen "Starter normalt", og om du vil "Vis ugenummer". Tilføj derefter op til 12 rækker, fx "Måltid", "Aflevere / hente", "Arbejdssted", "Markér dage", "Begivenheder", "Tjekliste med opgaver" eller "Tom". Giv hver række en overskrift og en højde, og flyt den op eller ned. "Start fra eksempel" laver en plan, du kan rette til.',
        },
        colorsAndSaving: {
          title: 'Farver og gem',
          body: 'Under "Navnefarver" giver du hver forælder en farve, og under "Babysitterfarver" giver du babysitterne en farve i hente- og bringerækker. Klik på "Gem", når du er færdig. En skabelon henviser til dine data i stedet for at kopiere dem, så hvert print viser det aktuelle. En række, som den, der printer, ikke kan se, bliver printet som "Ikke tilgængelig".',
        },
      },
    },
    groupsAndSharing: {
      title: 'Grupper og deling',
      sections: {
        groups: {
          title: 'Hvad er en gruppe',
          body: 'En gruppe er familiens fælles rum: børnene, de voksne der hjælper, og de kalendere I deler. Alle kalendere hører til en gruppe. Hvert medlem er "Ejer", "Administrator" eller "Medlem". Ejere og administratorer kan invitere, tilføje børn og ændre tilladelser; kun ejeren kan slette gruppen. Du opretter grupper under Grupper i Indstillinger.',
        },
        addMembers: {
          title: 'Tilføj voksne og børn',
          body: 'Voksne bliver medlemmer via en invitation. Linket virker i 7 dage, og kun for en, der logger ind med den e-mailadresse og har bekræftet den. Børn skal ikke inviteres: tryk "Tilføj et barn" for at sætte et af dine egne børn direkte ind i gruppen.',
          steps: {
            s1: 'Under "Grupper" i Indstillinger trykker du "Inviter" ved gruppen.',
            s2: 'Skriv "E-mailadresse", og vælg en rolle.',
            s3: 'Tryk "Send invitation". Buddy sender linket på e-mail.',
            s4: 'Brug gerne "Kopiér link" eller "Del" til selv at sende linket.',
          },
        },
        permissions: {
          title: 'Hvem kan redigere, og hvem kan se',
          body: 'Under "Kalendertilladelser" vælger du for hver rolle, hvad gruppens kalendere tillader: "Ejer" kan redigere og styre, "Bidragyder" kan redigere begivenheder og opgaver, "Læser" kan kun se. I en ny gruppe kan medlemmer se kalenderne.',
        },
        mealplanPermissions: {
          title: 'Måltidsplan-tilladelser',
          body: 'Under "Måltidsplan-tilladelser" vælger du "Fuld adgang", "Kun læsning" eller "Ingen adgang". I en ny gruppe kan medlemmer ikke se madplanen, før du ændrer det.',
        },
        shareMealPlan: {
          title: 'Del jeres madplan',
          body: 'Madplanen hører til din familie. Du deler den med en gruppe under "Del med en gruppe" i madplanen.',
        },
        shareMedicine: {
          title: 'Del medicin',
          body: 'Medicin hører også til din familie. Du deler en medicinplan med en gruppe under "Del med en gruppe" på medicinsiden.',
        },
        guardianVsGroup: {
          title: 'Grupper og værger',
          body: 'Et medlemskab af en gruppe gør ikke nogen til værge for dit barn. Vil du have en anden voksen til at styre barnets konto sammen med dig, så brug "Inviter en medforælder" ved barnet under Børn i Indstillinger.',
        },
      },
    },
    admin: {
      title: 'Indstillinger',
      sections: {
        account: {
          title: 'Din profil og dine data',
          body: 'Under "Din profil" ændrer du navn, e-mail, tidszone og sprog; hver har sin egen gem-knap, fx "Gem sprog". "Download mine data" giver dig en JSON-fil med alt, hvad Buddy har om dig og dine børn. "Slet min konto" viser, hvad der ellers bliver slettet, før du bekræfter.',
        },
        children: {
          title: 'Giv et barn sit eget login',
          body: 'Har barnet glemt sin adgangskode? "Nulstil adgangskode" giver barnet en ny midlertidig og logger det ud. "Fjern" afbryder kun din egen forbindelse til barnet. "Slet" sletter barnet og alle barnets data og virker kun, når du er barnets eneste værge.',
          steps: {
            s1: 'Under "Børn" skriver du "Fornavn", "Efternavn" og "Login-brugernavn".',
            s2: 'Tryk "Tilføj barn".',
            s3: 'Kopiér den midlertidige adgangskode. Den vises kun én gang.',
            s4: 'Giv den til barnet, som vælger sin egen adgangskode første gang, det logger ind.',
          },
        },
        groupsAndCalendars: {
          title: 'Grupper og kalendere',
          body: 'Opret en gruppe under "Grupper", før du tilføjer kalendere. Under "Kalendere" tilføjer du en kalender til en gruppe, du ejer eller administrerer. Alle medlemmer kan bruge "Abonnement" til en anden kalenderapp (se hjælpen om kalendere). Som kalenderens ejer kan du desuden bruge "Flyt til gruppe", "Skift ikon" eller slette den. Se hjælpen om grupper og deling for invitationer og tilladelser.',
        },
        aiAssistant: {
          title: 'Brug din egen AI-nøgle',
          body: 'Madplanens AI-assistent bruger din egen API-nøgle fra Anthropic, OpenAI eller Google. Nøglen gemmes for hele familien, og den første nøgle, du tilføjer, bliver den aktive.',
          steps: {
            s1: 'Under "AI-madplansassistent" trykker du "Tilføj nøgle" ved udbyderen.',
            s2: 'Indsæt din API-nøgle, og tryk "Gem".',
            s3: 'Tryk "Test forbindelse" for at tjekke, at nøglen virker.',
            s4: 'Har du flere nøgler, trykker du "Gør aktiv" ved den, der skal bruges.',
          },
        },
      },
    },
  },
};
