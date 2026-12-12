"""Reviewed evidence windows for a single source text and question revision.

Offsets here index the original Python text. The projection computes browser
coordinates after checking the passage, stem, key and stable question ID.
No matching by first occurrence of a candidate answer.
"""
from hashlib import sha256
import json

_WINDOWS = {
    # A Brief Introduction to Pepper · Q7
    'a316a898-d274-5f6b-87ec-b5c0c0c88cbc': (
        '259a17a6ab66755467fa14d205e781c71c7d4ccbf1ce301283f4c60a8bab9512', 'pain', 2050, 2187,
        'The Romans used pepper for pain relief across several medical conditions.',
        {}),
    # A Brief Introduction to Pepper · Q8
    '53315937-2b51-52d8-8ddc-42a5fbd17d26': (
        '666bcf8bc5a0869ea26a3f9897009c5e96e7ab51076eeff3ec977168bd2b5689', 'liquid', 2188, 2291,
        'Fever is the clue. Patients received a liquid preparation containing pepper.',
        {}),
    # A Brief Introduction to Pepper · Q9
    '92c5335d-8f99-555e-8fa0-09d64d1aa3e8': (
        'b881f5cd1dacabc2759684d006e6ad704a717cdb0ea169c90e3ba8790b47f7c4', 'poison', 2509, 2693,
        'The Sanskrit name refers to removing poison from the body.',
        {}),
    # A Brief Introduction to Pepper · Q10
    '6514fc59-53bd-5afb-86f9-15bb700e7f50': (
        '92984cac0862d44a859413bae67ea3264888725bd81dcfc9d63a3214e1bd21fc', 'teeth', 2767, 2918,
        'Pepper lotions treated dental decay, so the affected body part is the teeth.',
        {'question_text': "pepper was used to treat problems with people's ___"}),
    # A Brief Introduction to Pepper · Q12
    '049f1cd2-307a-5bbf-8ae4-907524c884cf': (
        'd8380b4532c524f97db8243fe9056c248d17c7a7807a5124e0f8b8a4a5fa6c06', 'recipes', 3166, 3351,
        'The large quantities are specified in cooking recipes from that period.',
        {}),
    # A Brief Introduction to Pepper · Q13
    'cfab31a5-8d5d-5f03-82a7-c73a346d8d59': (
        '4b68572ee36d0f07dcaa76aba243c5f45b147d9a701dd84a478577651d993dcf', 'pockets', 3696, 3843,
        'Pockets were banned so employees could not hide stolen pepper in their clothes.',
        {}),
    # A survivor's story · Q8
    '438782dc-8652-5862-8a40-6be3d73208ba': (
        '848f9f5f45cc40d9790a3e9e11e39486bd882a2dd759a661a88edbef19239992', '29 centimeters', 911, 1043,
        'The measurement from head to tail gives length. The figure in grams gives weight.',
        {}),
    # A survivor's story · Q13
    '50db2828-83e8-5917-80a0-78b38aaf57e1': (
        'bfd64d824aacfc1f4f78d6d99850d5a5dda00416773f9ae16539b5fe3a64b11c', 'poison', 3292, 3431,
        'The owl can eat prey that has ingested poison, allowing the substance to accumulate.',
        {}),
    # Advertising needs attention · Q8
    'ba5dd646-4eef-529e-8dc3-4a8fccd71edb': (
        'f9faa3c8eedc7122b4d0c1c83f0eac44422b9c36686619d18b26ed7362893776', 'regular commuters', 1435, 1595,
        'Rayner singled out people who make regular journeys to work.',
        {}),
    # Advertising needs attention · Q9
    '2576de75-d308-52d6-8305-44846c15c3f9': (
        '416c9d43afd639f51f7d6714ce59bb607093def1e0862bfe2fede6ec99032b11', 'visual processing', 2089, 2260,
        'Raymond studied visual processing before she moved into consumer psychology.',
        {}),
    # Advertising needs attention · Q10
    '2e53261d-cbbf-54ee-8f24-b1d2e474246c': (
        'bf34da6d0aed158a74d89a92cb5db4dee601428f42b028609397af4931605731', 'the secondary images', 3270, 3459,
        'Readers notice the main picture but often overlook secondary images.',
        {'accepted_answers': ['secondary images']}),
    # Advertising needs attention · Q12
    '9a50ef0c-3185-5a2c-85ee-a75287f05a0c': (
        '7d21551dd7db16418f4cdb3f75b526f193902dcf131c7917c36bf98adf9e5267', 'intrusive product placement', 4574, 4787,
        'The film example describes irritation caused by intrusive product placement.',
        {}),
    # Advertising needs attention · Q13
    'c6515d86-ea5c-58aa-8cb2-14d995a72c94': (
        '706c504c09035157836ef0d973c38bbb276b41742977326857ab22a5f27fa0df', 'the holiday season', 5191, 5324,
        'Competition for attention is especially intense during the holiday season.',
        {'accepted_answers': ['holiday season']}),
    # Amateur Naturalists · Q34
    '2b14ddea-3328-55b9-87ce-1ebf7588b3f4': (
        '50b612ef8a598dab3ab33605e797b23a2348eaa2f3b9ee7a8fc92a48f41eda6d', 'bee-keeping', 70, 203,
        'Coates recorded observations about keeping bees. Both beekeeping and bee-keeping name this activity.',
        {}),
    # Amateur Naturalists · Q36
    'e4ad9ec2-b90d-512c-8583-c67cb37ecf91': (
        'c523827909489725ec77dede95238ea46f028c971bceac7846647d90ad4ea4cf', 'droughts', 3339, 3572,
        'Droughts could halve breeding populations at the ponds and reduce waterfowl numbers.',
        {}),
    # Bovids · Q9
    'b6ee42be-2084-5af9-8527-87321de28eba': (
        'bdd712cb79c96ca19a31a257c6429ab60e9f8fe2e2478fed3979d4fe559cf623', 'the royal antelope', 630, 912,
        'At only 25 cm at the shoulder, the royal antelope represents the small end of the range.',
        {'accepted_answers': ['royal antelope']}),
    # Bovids · Q10
    'ac71e871-3fbf-534e-8906-22701b9102b0': (
        'c69283ce2f103161cc7de3a046bb20e676c674216802435239032c5504b32985', 'the auroch', 2175, 2391,
        'The auroch is explicitly described as extinct. The other examples still survive in the wild.',
        {'accepted_answers': ['auroch']}),
    # Bovids · Q13
    '57c1ef9b-a6f1-5a5c-8bc3-ea05ecb71c3a': (
        '3f9d793c29dd7c72c684721fa3f1f07331f25aff2a83d1ebedca1a4bc12056bb', 'the pronghorn', 3945, 4068,
        'The sole survivor of the Antilocapridae is the pronghorn.',
        {'accepted_answers': ['pronghorn']}),
    # Classifying Societies · Q9
    '6fa417d1-140e-5922-8457-97d1c63bc2be': (
        '198de1b3e8732edfd85af4166b0de37f60897c68287675c4522d577e52a9f7bd', 'nomadic', 1617, 1764,
        'The alternative to settled farming is a mobile, nomadic way of life.',
        {}),
    # Classifying Societies · Q11
    '73cfc8b2-3d28-5a52-87df-f9bb3d20d415': (
        '55cd84f498ed70eee24d4c13a304a3a27b78885b0983563e4843dd2e53fc43d2', 'foodstuffs', 3122, 3362,
        'The chief receives surpluses of foodstuffs and crafts. These goods can then be redistributed to subjects.',
        {}),
    # Classifying Societies · Q12
    '61c83165-6f32-50f1-8fa0-37b8ee93af36': (
        '7a430a77e91df1dc7bb4eba74056415ac113a918daf6936918a43f3e57db5954', '20,000 persons', 3495, 3592,
        'The upper end of the population range is about 20,000 persons.',
        {'accepted_answers': ['20,000', '20000', '20000 persons']}),
    # Classifying Societies · Q13
    'c8d7727d-4779-576c-80e4-c7c60c032390': (
        '17a56c245d47e444fcac68487d1dd85ec90e256d38e4401a6841c0334a116663', 'craft specialists', 3909, 4074,
        'Craft specialists rank immediately above agricultural workers and poorer urban residents.',
        {'question_text': 'Which group ranks just above agricultural workers in an early state? ___'}),
    # Computer games · Q1
    'ed9095a9-f3ae-5cf6-8608-f34aa3d2c5ff': (
        'b43560ec30f42ec0abfef35e4fe0aaf2024fb15a53bd183faada2656f8965635', 'adaptation', 1028, 1265,
        'Converting Spacewar for arcades became financially viable. The noun for the conversion is adaptation.',
        {}),
    # Computer games · Q2
    '7b040670-8616-58f5-863d-958b02201a9f': (
        'af33b1d575ee5801333a9a8e42c99005d95992a08210b3b9af248acb6cca4b3f', 'Pong', 1474, 1564,
        'The first coin-operated hit was Pong. The question asks for the game title.',
        {}),
    # Computer games · Q3
    '0183dfbe-3956-5add-8879-668cf2404679': (
        '76faee27cc706fffe607e96408b1d4c8a8c65a6fb47eed4ec7d9699a1626b68a', 'Atari', 2113, 2239,
        'In 1976 the founders sold their stake in Atari. The blank asks for the company.',
        {'question_text': 'In 1976 the founders of ___ sold their share in the company.'}),
    # Computer games · Q6
    '19567233-0ecb-5488-86d9-de185b4cbeaf': (
        'bb46af1fc193278d15205ff0d4941c1b480738047321d5f15f0ab0b23cad710a', 'Playstation', 4797, 4937,
        'PlayStation led sales of games hardware and software in 1999. The passage compares the whole sector with cinema revenues.',
        {'question_text': 'In 1999, ___ led sales of game hardware and software.'}),
    # Conformity · Q37
    '463c165b-098c-5ace-85de-dfd89fb8dd92': (
        '8eb83db5a1f595378d8e189585acbf4eb0b6b805c14119f1ca3306fce6801b24', 'internalization', 3993, 4110,
        'People genuinely consider the group view more valid. This process is internalization.',
        {}),
    # Conformity · Q39
    '4d5b1592-c51d-53ca-8340-bf5709bd048d': (
        '65b037505d96bf077474c6dc79c6a156a871cb32139725b8ff52a9bb83d88f30', 'identification', 4326, 4539,
        "Adopting a group's values out of a desire to belong is called identification.",
        {}),
    # Conformity · Q40
    'c925af2a-83af-5ea6-8039-0dc33b69ddd6': (
        '65b037505d96bf077474c6dc79c6a156a871cb32139725b8ff52a9bb83d88f30', 'teenager', 4506, 4720,
        'The example concerns teenagers adopting peer-group values. The plural fits the phrase “typical of”.',
        {'correct_answer': 'teenagers', 'accepted_answers': ['teenager']}),
    # Egypt's ancient boat-builders · Q18
    '5a7914f3-c471-55c6-83cf-686b0129c8fb': (
        '7d4bc953d5e35bb40d36dbb93299375bbde3dd5eba5be77a89cf30dcdc854c38', 'temple', 1, 173,
        'The carvings depicting the voyage from Punt were on a temple wall.',
        {}),
    # Egypt's ancient boat-builders · Q19
    '9608c7d3-2358-5f52-82a6-28cfff929917': (
        'b6b8b0bd2e047c1a893ebd798854d323ea5d3c6f5c4a227e3c1b91e95949a932', 'harbour', 1073, 1198,
        'Merchant ships would have needed shelter. The researchers looked for a harbour.',
        {}),
    # Egypt's ancient boat-builders · Q20
    '91a7260e-b067-5209-8b02-f2f8db3ae33f': (
        'c880d356fa09c66bef33fcbc85de10e0f6fa0b97142c869951cf11b2b5ec8bdd', 'entrance', 1432, 1527,
        'The precisely rectangular entrance showed that people had shaped the cave.',
        {}),
    # Egypt's ancient boat-builders · Q21
    'b7ff2e0c-14e8-57b7-81af-bc0ba0721590': (
        'e3eea25ed8a2508224cf17402a1f7205164789bedc4130666aca76de052ad88f', 'holes', 2109, 2209,
        'Shipworms produced the holes in the recovered objects.',
        {}),
    # Fishbourne Roman Palace · Q7
    '266960cd-aef2-588f-8ad9-0eb057c696bf': (
        '9a54a057af8a13904afee3bf9d353156ee35ebb029d24ff5a42058172513c4d5', 'Roman army', 81, 327,
        'The grain stores were used by the Roman army before the palace was built.',
        {}),
    # Fishbourne Roman Palace · Q8
    '11a65335-4e87-58f4-8771-673eb081ed51': (
        'cb340fdad34d14f80bcf29e32328e837d808bdf82ce1afe971b5cd7724a21247', 'gardens', 328, 435,
        'The palace was arranged around formal gardens.',
        {'accepted_answers': ['formal gardens']}),
    # Fishbourne Roman Palace · Q9
    'db44dcce-9454-5cbd-82e3-39178f76fb47': (
        '62068956060b520e3645373d4e2115f90ab41f1c8ecbf4e6505e104e36075444', 'floors', 436, 682,
        'Coloured mosaics replaced earlier black and white designs on the floors.',
        {}),
    # Fishbourne Roman Palace · Q10
    '3d33960a-5856-5f32-832a-5621786080b1': (
        '84d855cad3a2c3a16c8079af1c31c97d4ec37131832b949a77c7e8ce89bdb36a', 'wall', 870, 1087,
        'Workers laying a water main uncovered a wall, prompting systematic excavation.',
        {}),
    # Fishbourne Roman Palace · Q11
    '3605158b-9d0f-56a6-88e4-48643fddf2f2': (
        'c00eb918fc6ebd228efdb5e6be74ef99680673f4c5b5313b029b2ae0ec4ddb42', '93', 3814, 4141,
        'Lucullus was executed in or shortly after AD 93. This gives an approximate end date for his possible residence.',
        {}),
    # Fishbourne Roman Palace · Q13
    'b8c34e92-a69d-5499-8256-a70b43ff3b93': (
        '37617b0019d63d222f42518168bebb325935216ad052b390ef7207556548e192', 'modern museum', 4808, 4953,
        'The structure that now houses much of the surviving palace is a modern museum.',
        {'accepted_answers': ['museum']}),
    # Flying Tortoises · Q11
    'd3298d7d-09ca-49ef-a41e-a84631bb99d6': (
        '3bdcd22b80242edcf5e754f528febdf036c053d0d299372cedb3a6ab7b50c508', 'settlers', 1596, 1765,
        'The people referred to as “they” in the hunting sentence are the settlers who came to the islands.',
        {}),
    # Growing more for less · Q23
    'ea642639-cdb5-5317-895c-c7f9619bbfde': (
        'acbf6694700c66f4a62bf7afb7761d2e369850c0468ad40ba5db5d9faa7965bc', 'electron-magnetic radiation', 376, 553,
        'The measurements concern radiation reflected from the farmland. The hyphenated modifier and the noun fit the two-word limit.',
        {}),
    # Growing more for less · Q24
    'ac787182-5ab7-5962-8d74-746100b53c60': (
        'acbf6694700c66f4a62bf7afb7761d2e369850c0468ad40ba5db5d9faa7965bc', 'Henri Douche', 2261, 2486,
        'Henri Douche links uncertain weather patterns to growth in satellite monitoring.',
        {}),
    # Growing more for less · Q25
    '7ec04bb3-f032-5eda-8635-d513fbaa0bbe': (
        'acbf6694700c66f4a62bf7afb7761d2e369850c0468ad40ba5db5d9faa7965bc', 'crop failure', 3210, 3443,
        'The policies protect against crop failure in countries at risk of famine.',
        {}),
    # How to find your way out of a food desert · Q1
    'bd876b82-450c-5351-8ffd-531a0d1d774c': (
        '7b73eb96cbc341ad4d9a1c7af37f9d006ecc0e136b278dab86335c11020a6b09', 'location', 280, 501,
        'Each dot on the map marks the specific location of a store.',
        {}),
    # How to find your way out of a food desert · Q2
    '391bb7e7-4705-5768-88f9-9294da64f711': (
        'ae503ffc317510e51aaab2e859ffe52b5e32d645d22b5ca85565d53b60efdef8', 'policies', 1026, 1200,
        'Officials can use the data to develop policies on food sales and availability.',
        {}),
    # How to find your way out of a food desert · Q4
    'a6e17f68-6e29-51d8-85b1-054169d2a78e': (
        '5b70c9008abf51c3873bafeebdd117be261c7c29e7fb6268862c41220d9026ed', 'incomes', 1625, 1806,
        'The researchers describe residents receiving minimal incomes for their work.',
        {}),
    # Is Graffiti Art or Crime? · Q12
    '23cc48e0-aa48-4cb5-8ab5-8ff2e0d3fff7': (
        '4d5977c3b85c525c4ef8b66e83b515c6c91ba60f95679562ea0705212dbda324', 'tag', 1847, 2004,
        'Police recognise distinctive signatures known as tags. The singular name for one signature is a tag.',
        {'question_text': 'The stylised signatures familiar to the police are known as ______.',
         'correct_answer': 'tags',
         'accepted_answers': ['tag']}),
    # Marketing and the Information Age · Q37
    'd00501ee-2f84-55a1-8a50-8f4f76517a08': (
        '4e84e221149caed890317ed14bbe1dc0a9f2de97cbce4ad8d4f1813db3c553aa', 'marketing managers', 4737, 4868,
        'The system starts by asking marketing managers what information they need.',
        {}),
    # Multiple Intelligences · Q12
    'dbc50113-c03c-5000-881e-0dff38f24c8d': (
        'e868632e6442ccfc51218fbba653abd6d57b5d91169eae73af96de3bc6b33db5', 'failure', 3747, 3940,
        'Learners who see intelligence as fixed may interpret failure as evidence of low ability.',
        {}),
    # Multiple Intelligences · Q13
    '35de2a75-e736-5877-8b85-84e7c2b3c8f3': (
        'e868632e6442ccfc51218fbba653abd6d57b5d91169eae73af96de3bc6b33db5', 'individual differences', 4421, 4597,
        'Gardner proposes adapting educational practices to the individual differences between learners.',
        {}),
    # Reading Passage 2 · Q22
    'bdb79f78-a0a5-5ead-82c3-afbc8c908c8f': (
        '40466007a66a7dd41bae362ae32c46dae4ce84451d147f6d7a08854a8a1c8af5', 'cross-pollination', 2131, 2402,
        'Cross-pollination requires a bee to visit further flowers instead of returning straight to the nest.',
        {}),
    # Reading Passage 2 · Q25
    '404f5fa2-a7a7-53d6-8236-4d16ca3d9c26': (
        'bd63ee4c99cae34630e4961327f37453610090496571eee4549857ac06beeefa', 'trap-lining', 4036, 4253,
        'The repeated foraging route between familiar trees is called trap-lining.',
        {}),
    # Reclaiming the future of aral sea · Q10
    '51974c35-2172-4a4c-8e1b-c58e38c3e220': (
        '14936d7f91de324b219c924e64a33028d7337720e924f3f3ca66c67167aa8f7c', 'freshwater and sediment', 1352, 1467,
        'Spring floods supplied the wetlands with freshwater and enriched sediment. The second blank asks what decreased.',
        {'question_text': 'The wetlands depended on ______ supplied by spring floods. These floods ended '
                          'when 11 ______ decreased.',
         'answer_constraint': {'max_words':3},
         'accepted_answers': ['freshwater and sediment', 'freshwater, enriched sediment']}),
    # Saving the Bittern · Q21
    '6116e3e4-2209-5f09-83f7-c3ef5ffe58f8': (
        'de562625642da733845bcbdf737d38e63ef4b2cf9944c717b4e96b5e4ae6cc48', '1950', 181, 303,
        'The peak population is explicitly dated to 1950. The later reference describes recovery.',
        {}),
    # Saving the Bittern · Q22
    '65a3e616-fc04-5547-88c2-6293679ee396': (
        'c04f13477aaf11d9a89b6b932f483c59dd497d6e42c729c5eb02e99c9c2f5b97', 'shy', 1043, 1189,
        "The adjective describing the bird's temperament is shy. Its habit of hiding illustrates this.",
        {}),
    # Saving the Bittern · Q24
    'c3408abc-3487-5f89-8b75-8b11365cf6ae': (
        '5b7067655b1489d98c5c191499cbe23c79029e0cf2000c7f74f06318b1bbda10', 'fish', 3942, 4026,
        'The sentence about prey fed directly to the chicks identifies fish.',
        {}),
    # Saving the Bittern · Q25
    'd987d781-45a4-5a70-8571-7c78a8e81379': (
        'b34ee88f73cc1c8c337c5a4b34af7fd7ac4cf7f389df69eadd6f6b166a7e8a53', 'otters', 4870, 4979,
        'Otters are another species that benefited from the work to restore the wetland.',
        {}),
    # Sir Francis Ronalds and Telegraph · Q6
    '401a5e76-a706-4b93-ac35-caaebf205dd5': (
        '034af786fd956309bdabf89d0c35e4e49f8d9583c024002a21e1722660355055', 'letters and numbers', 1359, 1510,
        'The dials bore both alphabetic letters and numbers. Both categories are required. Use at most four words.',
        {'answer_constraint':{'max_words':4,'number_allowed':True,'word_budget':'words_and_number'},
         'accepted_answers':['letters and numbers','letters, numbers']}),
    # Starting school later has positive effects on teens · Q7
    '20ae4a7e-2668-5667-8ad9-af1c1046f833': (
        '8c542e519be31980ec204d2644285117c8533a8bc91acdf64df57173c343a6ea', 'sleepiness', 1997, 2184,
        'Melatonin brings on sleepiness. Puberty shifts the timing of its release.',
        {}),
    # Starting school later has positive effects on teens · Q8
    '18e456c5-18f7-5525-832b-592809c455ef': (
        'cb4af58d29f2de6ef7ac0295047dc14be0fea4c9011c1aad377a45f5d4b461ff', 'alertness', 2581, 2707,
        'The low point in alertness occurs later in adolescents than in adults.',
        {}),
    # Starting school later has positive effects on teens · Q10
    '782271d1-4f88-59b5-87e5-be61003068bb': (
        '1fca1bf8e59fa3d5326c3af64751862678d109e092a61d0f6ce6305434f85ffd', 'soda', 3370, 3682,
        'In the Massachusetts survey, most students obtained their caffeine from soda.',
        {}),
    # Starting school later has positive effects on teens · Q11
    '57130f9f-cf3b-5d67-8a35-87ab52d9fa6a': (
        '6ce33af022fb1b1a0aed1778574100480e71918e9c7e891e73104ee2cf57c318', 'five hours', 3793, 3953,
        'Up to five hours describes the maximum time caffeine stays in the body.',
        {'accepted_answers': ['5 hours']}),
    # Starting school later has positive effects on teens · Q12
    'ee3652b3-ec33-57cc-8870-d225a47263cc': (
        'eb5d0fcd8f9c98010782973c9bff1d994a05aadae1cd7f8b18861f87f250a224', 'quality', 3954, 4047,
        'Even when teenagers fall asleep, caffeine reduces the quality of their sleep.',
        {}),
    # Starting school later has positive effects on teens · Q13
    '0771cb15-f6a2-53a6-8f45-33046d72106f': (
        '2c28bb960efdef6b42c48014c3cc49a3445103a88881114b592fb80a0d30afc6', 'brains', 4048, 4209,
        'The passage identifies uncertainty about the effects of caffeine on developing brains.',
        {}),
    # The aerofoil · Q11
    '2899ae79-4766-4e2a-a51e-1e811d72532a': (
        '3db707cc7a0577fc04a54377aa8c936ed9ba7d2ec24691a1ca66bc7205a83eb3', 'ends', 2947, 3180,
        'The location is the ends of the wings. The name of the control surface belongs in the preceding blank.',
        {}),
    # The dingo debate · Q24
    '121fa353-66b8-5d40-876c-8f3c601dd14a': (
        '0902ca7ad439e2653f1a57fc23e4d584df30ac7214cd7c2855065737c2db3b65', 'Tasmanian tiger', 876, 1076,
        'Dingoes became the top predators as the Tasmanian tiger disappeared.',
        {}),
    # The dingo debate · Q26
    '93fcf51d-409a-53e2-851b-4089b1833de4': (
        '08872865b42ccf1c47333f0ff68c7d533cfb545817376b7ef8957f1e57c66000', 'overpopulation', 2199, 2491,
        'Slower reproduction limits overpopulation when food supplies are unreliable.',
        {}),
    # The History of Early Cinema · Q4
    '76a0d87f-d8d7-4f04-aa44-402c4aa90525': (
        '7ad5f371d24f268ef1fe2f02852491be64b7cd808dc56e49298f3b9bc1ee8591', 'cartoons and serials', 3801, 3945,
        'Cartoons and serials were both generally produced outside the major studios. The question requires both types.',
        {}),
    # The History of Tea · Q5
    '8f61a37b-de8e-498f-b672-9a6ad19cbbb0': (
        '18273100470ad1a76962aaa1c0f9c7fffb7e5ce566de2c6e505ab14f9ff8d45a', 'smuggling', 3981, 4287,
        'High taxation encouraged smuggling. The government cut the tax and smuggling almost disappeared.',
        {}),
    # The History of the Chicken · Q8
    '206de4d5-b6a7-5252-8373-31d23bb6fbce': (
        'a8b72f978614fa507aa98b9ccbfb59cbaf5fe83e2a2d2e859f16eeacae105b0c', 'zoos', 2232, 2317,
        'The birds were brought to Egypt for fighting and as additions to zoos.',
        {}),
    # The History of the Chicken · Q10
    '32fa4737-99b2-509e-89e2-dd06578453ae': (
        'e0c6feb788a9eb8ae2649ac7ed0851d23cd8d40c159c4e2836b18c092a2097bc', 'artificial incubation', 2540, 2657,
        'Artificial incubation allowed eggs to develop while hens continued laying.',
        {}),
    # The History of the Chicken · Q11
    '28b10a13-622d-538b-80e8-fe7cdfc3c7b8': (
        'b5f9636e93c6f9603f727df07e879ca87e108dea9afc68a2bd6ecb8e905e10dd', 'humidity', 2788, 2968,
        'The humidity had to stay close to 55 percent for normal development.',
        {}),
    # The History of the Chicken · Q12
    'a5d7b7cd-bb7e-531d-839a-eaa51b9d6484': (
        'df9cdf1ae953f9e94e151f5115ed45c01447c942f9af573c4c55ff37b992000f', 'ovens', 2969, 3172,
        'The rooms functioned as ovens, with corridors and vents to regulate heat.',
        {}),
    # The History of the Chicken · Q13
    '09ba3d49-ca9a-5195-8699-da646a8d1b81': (
        'eed819d95ada7c3998420353fdb80a93f468660253603dbab993a51c850ea3dd', 'predators', 4300, 4419,
        'Indoor housing sheltered chickens from harsh weather and predators.',
        {}),
    # The last man who knew everything · Q8
    '6dcd8c16-cd1f-5853-851e-ce89e49756b7': (
        '2547ed61e1c25b670681d2206b7c6a8ee8256783b5c7e00264498c15651e4e3d', '46', 0, 277,
        "The 46 biographies were part of Young's total contribution of 63 articles.",
        {}),
    # The last man who knew everything · Q11
    'e6c9d938-9134-5531-8c80-d323ed185c33': (
        '725edf662ce5012829a9f7289f14cbac8e8460d6b07531ec8e0cb3acbdc80127', 'Richard Brocklesby', 2583, 2773,
        'Young followed the example of Richard Brocklesby when he decided to study medicine.',
        {}),
    # The last man who knew everything · Q12
    'bfed706e-54b3-581e-8c02-37acf02a89f7': (
        '4c7ad6281693a9ffcf546e5bbdd00740ca96bf43d59da33de44c5bb8dc91e043', 'The Royal Institution', 3190, 3337,
        'Young was appointed to a professorship at the Royal Institution in 1801.',
        {'accepted_answers': ['Royal Institution']}),
    # The last man who knew everything · Q13
    'b4b79d34-24d8-5d3c-8e2f-5561c58bd08e': (
        'bf85c41ae32a679084af1efffc15f07e39170a68c98d917dc989fe52e970f5ea', 'gas lighting', 3338, 3503,
        'The London street improvement concerned the introduction of gas lighting.',
        {}),
    # The Long View · Q8
    '504dfd66-826e-4575-a813-676c18091246': (
        'cd755eecfbef528e4b5017abb02e6310c0ff55c1083ba0f9ff11a8d3650a1975', 'energy purchased', 728, 943,
        'Shell considered how the kinds of energy people buy could affect future lifestyles. The word energy fills the blank.',
        {'answer_constraint':{'max_words':2}, 'correct_answer': 'energy', 'accepted_answers': ['energy purchased']}),
    # The pesticide-free village · Q5
    '83677aec-c533-5921-8896-cd3ada58bce3': (
        '7e692a42f6990fcb5ab3f71e4438ed095eb1962d3bb3050437426840052efd97', 'evergreen tree', 3028, 3121,
        'The blank follows an article and asks what kind of plant neem is. It is an evergreen tree.',
        {}),
    # The pesticide-free village · Q7
    'db309a6f-2b78-5870-814f-6e40c2616e68': (
        '7e692a42f6990fcb5ab3f71e4438ed095eb1962d3bb3050437426840052efd97', 'a powder', 3492, 3631,
        'Grinding neem seeds produces a powder before the soaking stage.',
        {}),
    # The pesticide-free village · Q10
    '61dd8085-9397-52e8-87a7-fc6f2a98e58e': (
        '7e692a42f6990fcb5ab3f71e4438ed095eb1962d3bb3050437426840052efd97', 'nitrogen', 3632, 3735,
        'The fertiliser contains a high level of nitrogen.',
        {}),
    # The Wonder Plant · Q12
    'a596bcb7-5cbf-5cb2-89ed-236261e55814': (
        'e66a39c60da523782cc04c59db5f3c0b68086828408db088a9ad55d50fdf3c3e', 'soil erosion', 2166, 2267,
        "Bamboo's shallow rhizomes help prevent soil erosion.",
        {}),
    # The Wonder Plant · Q13
    'b219630a-3d45-5897-8b00-2ad53f1bd540': (
        '3e3c8b89f453e8afe8061590ec3ac3904f74c381c609dcc24b8869f3812a04f6', 'paper', 3034, 3199,
        'Paper is identified as one of the fastest growing products made from bamboo.',
        {}),
    # What Lucy Taught Us · Q6
    '31828c15-cb86-596c-8658-0dd2fbf503ce': (
        '84c6693e9287dd76b24a900ba88bcb2b1f63affba16e7b5edc0b7df09808682b', 'branches', 2569, 2691,
        'Walking upright may have helped early humans move along flexible branches.',
        {}),
    # What Lucy Taught Us · Q7
    '81717e86-a1cb-5af3-82e0-64b0268d40d3': (
        'f4e5211ffebc9106f15ad507c8b952b77c7c1feb06b86a6ca7a7ecc469634579', 'ground', 2838, 2976,
        'A search for food may have prompted the move down to the ground.',
        {}),
    # What Lucy Taught Us · Q8
    'd8bf1108-6b8b-5218-8d95-8d2f2b92ad09': (
        '22017ad96633034d43b2a73104a661acfc2aa68002b77a76f7225e84e47d0d37', 'teeth', 3084, 3252,
        'Food trapped on preserved teeth provides evidence of dietary changes.',
        {}),
    # What Lucy Taught Us · Q10
    'd34b4117-807f-5ec8-893d-2cf2c4329f2f': (
        '6e60d6f299dc0eda947ffe798776b04aa6e632ae11c0af67b8e7299d2ebdc59d', 'eggs', 3474, 3608,
        'Fossilised eggs near the skeleton suggest a possible food source.',
        {}),
    # What Lucy Taught Us · Q11
    'd1a16afe-1847-5e22-8ad9-16ce671bc323': (
        'cfc90268a94721987d4cfcfc024e80bab9d80b6f370c19a9c9dcbbfefab9c914', 'bones', 3791, 3976,
        'The scratches on animal bones provide possible evidence of tool use in eating meat.',
        {}),
    # What Lucy Taught Us · Q12
    '5c5bed36-8b16-5f96-8711-51b44285672b': (
        'aa8ff7b777bb6c054a3d76d8189f21baf1ae366e0545b6014977dedee8eeab73', 'childhood', 4207, 4324,
        'Lucy had a shorter childhood and became independent sooner than modern humans.',
        {}),
    # What Lucy Taught Us · Q13
    '3146551b-33bd-5916-87c7-0597df2a6a42': (
        '107c9b8e7548fb74041483f8192894521b3ba901a1c322a6cb09810b5671d5c1', 'brains', 4553, 4677,
        'The comparison concerns how early the brains of young humans matured.',
        {}),
    # Why Good Ideas Fail · Q10
    '5fea4dec-5c14-41a4-b850-711914e29d9e': (
        '7f6f2e8bd51b4d54b55080171028c75c835cc9d103c12db78eda72e6a5250997', 'behavior', 2988, 3167,
        "Researchers observed behaviour in consumers' homes. Both British behaviour and American behavior are accepted.",
        {}),
    # Reclaiming the future of aral sea · Q11
    '552c3cbf-e6a2-411a-958b-5c57f88ba9ef': (
        '9c2ed6ca1d762835f6aa6421784794d6d5fb5d38636c10773467ac728cf51b4b', 'river flows', 1352, 1467,
        'Reduced river flows ended the floods. This blank asks what declined, while the previous one asks what the floods supplied.',
        {'question_text': 'The wetlands depended on 10 ______ supplied by spring floods. These floods '
                          'ended when ______ decreased.'}),
    # The aerofoil · Q10
    '83a64fdc-8dad-4eb3-80de-e42487379d9d': (
        '39d54c42f30e86d6e7b359c4bf9ae952ae3fc082c99686343055bedc789c9868', 'flaps', 2947, 3180,
        'The movable controls are flaps. Their location is the answer to the next blank.',
        {}),
}
WINDOW_EDITION = sha256(json.dumps(_WINDOWS,sort_keys=True).encode()).hexdigest()


def reviewed_window(row, body):
    item = _WINDOWS.get(str(row['id']))
    if not item or not body or not row.get('question_text'):
        return None
    fingerprint, key, first, last, explanation, edits = item
    if row['correct_answer'] != key:
        return None
    if sha256((body+'\0'+row['question_text']).encode()).hexdigest() != fingerprint:
        return None
    result = {**edits, 'evidence_quote':body[first:last], 'explanation':explanation}
    if 'accepted_answers' in result and 'answer_constraint' not in result:
        result['accepted_answers'] = list(dict.fromkeys(
            [*(row.get('accepted_answers') or []), *result['accepted_answers']]))
    return first, result
