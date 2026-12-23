# Builds sidebar-extension/emoji-data.js. From this folder:
#   node list.mjs > list.json && python3 build.py ../../sidebar-extension/emoji-data.js
# Add --check instead of a path to print the groups for eyeballing.
import json, re, sys, unicodedata
emoji = json.load(open('list.json'))

def name(e):
    return unicodedata.name(e[0], '').lower()

def kw(n, *words):
    return any(re.search(r'\b' + w + r'\b', n) for w in words)

PEOPLE = r'hand|hands|finger|fingers|thumbs|fist|palm|palms|person|man|woman|men|women|boy|girl|baby|adult|child|older|family|couple|prince|princess|bride|groom|dancer|dancing|santa|claus|angel|fairy|vampire|zombie|genie|merperson|elf|mage|superhero|supervillain|ninja|ear|nose|eye|eyes|tongue|mouth|leg|foot|brain|lungs|heart anatomical|anatomical|tooth|bone|muscle|biceps|nail|selfie|footprints|bust|busts|speaking head|guard|guardsman|police|detective|construction worker|pregnant|breast|kiss|wrestlers|fencer|horse racing|skier|snowboarder|golfer|surfer|rowboat|swimmer|bicyclist|cyclist|juggling|lotus position|bath|sleeping accommodation|levitating|troll|crown|shoe|shoes|boot|boots|sandal|hat|cap|dress|kimono|sari|swimsuit|shorts|bikini|clothes|shirt|jeans|necktie|t-shirt|coat|gloves|scarf|socks|lipstick|ring|gem|glasses|sunglasses|goggles|lab coat|safety vest|briefs|purse|handbag|pouch|backpack|school satchel|thong sandal|ballet|folding hand fan|hair pick|military helmet|helmet|billed cap|top hat|womans|mans|tophat|graduation|pierced|deaf|ghost|alien|robot|clown|ogre|goblin|imp|skull|pile of poo|jack-o-lantern|japanese ogre|japanese goblin|extraterrestrial|space invader|smiling face with horns|footprint|fingerprint|people|haircut|massage|bow|bowing|raising|gesturing|pouting|frowning|shrugging|facepalm|tipping'
ANIMALS = r'dog|cat|mouse|rat|hamster|rabbit|fox|bear|panda|koala|tiger|lion|cow|ox|buffalo|pig|boar|frog|monkey|gorilla|orangutan|chicken|rooster|hen|chick|hatching|bird|penguin|dove|eagle|duck|swan|owl|dodo|feather|flamingo|peacock|parrot|turkey|wolf|horse|unicorn|zebra|deer|bison|moose|donkey|goat|ram|sheep|llama|giraffe|elephant|mammoth|rhinoceros|hippopotamus|camel|kangaroo|badger|beaver|otter|sloth|skunk|raccoon|hedgehog|bat|squirrel|chipmunk|lizard|snake|dragon|sauropod|t-rex|whale|dolphin|seal|fish|tropical|blowfish|shark|octopus|shell|spiral shell|coral|jellyfish|snail|butterfly|bug|ant|honeybee|beetle|lady beetle|cricket|cockroach|spider|scorpion|mosquito|fly|worm|microbe|crocodile|turtle|crab|lobster|shrimp|squid|oyster|bouquet|blossom|cherry blossom|flower|rose|wilted|hibiscus|sunflower|tulip|hyacinth|seedling|potted|evergreen|deciduous|palm tree|cactus|sheaf|herb|shamrock|four leaf|maple|fallen leaf|leaf|leaves|empty nest|nest|mushroom|rock|wood|lotus|moose|goose|jellyfish|wing|phoenix|paw|poodle|guide dog|service dog|tiger|leopard|orca|hyacinth|root vegetable|fingerprint|splatter'
FOOD = r'grapes|melon|watermelon|tangerine|lemon|lime|banana|pineapple|mango|apple|pear|peach|cherries|strawberry|blueberries|kiwifruit|tomato|olive|coconut|avocado|aubergine|eggplant|potato|carrot|corn|maize|pepper|cucumber|leafy|broccoli|garlic|onion|peanuts|beans|chestnut|ginger|pea pod|bread|croissant|baguette|flatbread|pretzel|bagel|pancakes|waffle|cheese|meat|poultry|bacon|hamburger|french fries|pizza|hot dog|sandwich|taco|burrito|tamale|stuffed|falafel|egg|cooking|shallow pan|pot of food|fondue|bowl|salad|popcorn|butter|salt|canned|bento|rice|curry|spaghetti|sweet potato|oden|sushi|fried shrimp|fish cake|moon cake|dango|dumpling|fortune cookie|takeout|oyster|soft ice cream|shaved ice|ice cream|doughnut|cookie|birthday cake|shortcake|cupcake|pie|chocolate|candy|lollipop|custard|honey pot|baby bottle|milk|hot beverage|teapot|teacup|sake|champagne|wine|cocktail|tropical drink|beer|clinking|tumbler|cup with straw|bubble tea|beverage box|mate|ice cube|chopsticks|fork|knife|spoon|amphora|roasted|rice ball|rice cracker|cooked rice|steaming bowl|lettuce|harp'
ACTIVITY = r'jack-o|christmas tree|fireworks|sparkler|firecracker|sparkles|balloon|party|confetti|tanabata|pine decoration|japanese dolls|carp streamer|wind chime|moon viewing|red envelope|ribbon|wrapped present|reminder ribbon|admission tickets|ticket|military medal|trophy|medal|soccer|baseball|softball|basketball|volleyball|american football|rugby|tennis|flying disc|bowling|cricket bat|field hockey|ice hockey|lacrosse|table tennis|badminton|boxing|martial arts|goal net|flag in hole|ice skate|fishing pole|diving mask|running shirt|ski|sled|curling|direct hit|yo-yo|kite|pool 8 ball|crystal ball|magic wand|video game|joystick|slot machine|game die|puzzle|teddy bear|pinata|mirror ball|nesting dolls|spade suit|heart suit|diamond suit|club suit|chess|playing card|mahjong|flower playing|performing arts|frame with picture|artist palette|thread|sewing|yarn|knot|dart|circus|carousel|ferris|roller coaster|microphone|headphone|musical|saxophone|accordion|guitar|keyboard musical|trumpet|violin|banjo|drum|long drum|maracas|flute|clapper|moai|bowling|sports medal|first place|second place|third place|game'
TRAVEL = r'globe|world map|map|compass|mountain|volcano|mount fuji|camping|beach|desert|island|national park|stadium|classical building|building|brick|hut|houses|house|derelict|office|post office|hospital|bank|hotel|love hotel|convenience store|school|department store|factory|castle|wedding|tower|statue|church|mosque|hindu temple|synagogue|shinto|kaaba|fountain|tent|foggy|night with stars|cityscape|sunrise|sunset|bridge|hot springs|carousel horse|playground|locomotive|railway|train|tram|metro|light rail|station|bus|trolleybus|minibus|ambulance|fire engine|police car|taxi|automobile|car|sport utility|pickup|truck|lorry|tractor|racing|motorcycle|scooter|wheelchair|crutch|bicycle|skateboard|roller skate|bus stop|motorway|railway track|oil drum|fuel|wheel|light|traffic|stop sign|construction|anchor|ring buoy|sailboat|canoe|speedboat|ship|ferry|boat|airplane|aeroplane|parachute|seat|helicopter|suspension|mountain cableway|aerial tramway|satellite|rocket|flying saucer|bellhop|luggage|hourglass|watch|alarm clock|stopwatch|timer|clock|o.clock|thirty|new moon|moon|crescent|sun|thermometer|star|glowing star|shooting star|milky way|cloud|cyclone|rainbow|umbrella|high voltage|snowflake|snowman|comet|fire|droplet|water wave|tornado|fog|wind|rain|lightning|thunder|snow|planet|ringed planet|hole|motor boat|passenger ship|police|rail|church|motel|desert island|stadium|mountain railway|sun behind|sun with face|full moon|first quarter|last quarter|waxing|waning|earth'
SYMBOL = r'heart|atm|litter|potable|wheelchair symbol|mens|womens|restroom|baby symbol|water closet|passport|customs|baggage|left luggage|warning|children crossing|no entry|prohibited|no |forbidden|radioactive|biohazard|arrow|arrows|place of worship|atom|om|star of david|wheel of dharma|yin yang|latin cross|orthodox cross|star and crescent|peace|menorah|six pointed|aries|taurus|gemini|cancer|leo|virgo|libra|scorpius|sagittarius|capricorn|aquarius|pisces|ophiuchus|shuffle|repeat|play|fast|reverse|pause|stop|record|eject|cinema|dim|bright|antenna|vibration|mobile phone off|female sign|male sign|transgender|multiplication|plus|minus|division|heavy equals|infinity|bangbang|interrobang|question|exclamation|wavy dash|currency|dollar sign|medical|recycling|fleur|trident|name badge|beginner|circle|check|cross mark|curly loop|double curly|part alternation|eight spoked|eight pointed|sparkle|copyright|registered|trade mark|keycap|input|squared|circled|ideograph|button|red triangle|diamond|square|small|large|white|black|cl |cool|free|id |new|ng |ok|sos|up!|vs|koko|sa |hundred points|anger symbol|collision|dizzy|sweat|dash symbol|hole|speech|thought|zzz|chequered|flag|pirate|triangular flag|crossed flags|waving|top with|soon with|end with|on with|back with|vibration mode|high voltage|wheel|identification|end|on|soon|top|back|radio button|chart|currency exchange|heavy dollar|loudspeaker|speaker|bell|megaphone|postal horn|mute|hash|asterisk|digit|hindu|khanda|hamsa|smiling face with'

BLOCK = [
    (0x1F600, 0x1F644, 'smileys'), (0x1F645, 0x1F64F, 'people'),
    (0x1F7E0, 0x1F7FF, 'symbols'), (0x1F680, 0x1F6C5, 'travel'),
    (0x1F400, 0x1F43F, 'animals'), (0x1F330, 0x1F344, 'animals'), (0x1F345, 0x1F37F, 'food'),
    (0x1F300, 0x1F320, 'travel'), (0x1F3E0, 0x1F3F0, 'travel'),
    (0x1F170, 0x1F251, 'symbols'), (0x2190, 0x21FF, 'symbols'), (0x2B05, 0x2B55, 'symbols'),
    (0x3030, 0x33FF, 'symbols'), (0x00a9, 0x00ae, 'symbols'), (0x2122, 0x2139, 'symbols'),
    (0x2648, 0x2653, 'symbols'), (0x1F500, 0x1F53D, 'symbols'),
    (0x1F550, 0x1F567, 'travel'), (0x1F004, 0x1F0CF, 'activities'),
]

FIX = {
    'smileys': '🤣💬💭💕💞💤🗯️🗨️💢💥💦💨💫💯🕳️',
    'people': '💆💑🤦🫶🏂🏄🏇🏊🏌️🚣🚴🚵🚶🎅🏃🏋️🕵️🤘🤝🤶🤷🤽🤾🫵🦾🫦☝️👆👇👈👉',
    'animals': '🦁🦄🦊🦒🦓🏵️',
    'food': '🌭🌰🌶️🌽🫜🥂',
    'activities': '🎃🎽🎿🏹🎣🎴🏏🧸🪉🎱🪃',
    'travel': '🌬️🛟🎠🛢️🗾🗿🛑⭐🔥',
    'objects': '🖱️🪤🗡️🏺💡🖋️🚬🚽🚿🛀🛁🧯☎️✂️✒️💵📈📉📊📢📣📯📩📪📫📬📭📲🔋🔌🔍🔎🔏🔐🔑🔒🔓🔔🔕🔖🔗🔦🔧🔨🔩🔪🔫🔬🔭🔮🪪',
    'symbols': '☪️☸️✡️✴️♿🚩🚫🚭🚮🚯🚰🚱🚳🚷🚸🚹🚺🚻🚼🚾🛂🛃🛄🛅',
}
FIXED = {}
for g, chars in FIX.items():
    for e in emoji:
        if e in chars and (e + '\ufe0f' not in chars or e.endswith('\ufe0f')):
            FIXED[e] = g

def group(e):
    if e in FIXED: return FIXED[e]
    cp = ord(e[0]); n = name(e)
    for a, b, g in BLOCK:
        if a <= cp <= b: return g
    if 'face' in n and 'clock' not in n: return 'smileys'
    if re.search(r'\bheart\b', n) and 'anatomical' not in n and 'suit' not in n: return 'smileys'
    for g, pat in (('people', PEOPLE), ('animals', ANIMALS), ('food', FOOD), ('activities', ACTIVITY), ('travel', TRAVEL), ('symbols', SYMBOL)):
        if re.search(r'\b(' + pat + r')\b', n): return g
    return 'objects'

ORDER = [('smileys', 'Smileys & emotion', '😀'), ('people', 'People & body', '👋'), ('animals', 'Animals & nature', '🐻'),
         ('food', 'Food & drink', '🍔'), ('activities', 'Activities', '⚽'), ('travel', 'Travel & places', '✈️'),
         ('objects', 'Objects', '💡'), ('symbols', 'Symbols', '🔣')]
# Everyday words the Unicode names don't contain.
ALIASES = {
    '📺': 'tv', '💻': 'laptop ai code', '🖥️': 'desktop monitor', '🤖': 'ai bot', '🧠': 'ai ideas',
    '✉️': 'mail email', '📧': 'mail email', '🏦': 'finance', '💰': 'money finance', '🤑': 'money rich',
    '💸': 'money spending', '🧾': 'taxes bills', '💳': 'card payments', '💼': 'work job', '🏠': 'home',
    '🎵': 'music', '🎶': 'music', '🎧': 'music podcasts', '🎬': 'movies film video', '🍿': 'movies',
    '🎮': 'games gaming', '📚': 'reading library', '📰': 'news', '🛒': 'shopping', '🛍️': 'shopping',
    '✈️': 'travel flight', '🍔': 'food', '🍕': 'food', '💪': 'fitness gym health', '🏋️': 'gym fitness',
    '📅': 'calendar', '📆': 'calendar', '💬': 'chat messages', '📊': 'stats charts analytics',
    '🧪': 'science lab test', '🔧': 'tools settings', '⚙️': 'settings', '🎨': 'design art', '📷': 'photos',
    '🌱': 'garden', '🐶': 'pets', '💡': 'ideas', '🚀': 'launch projects startup', '🎓': 'school learning education',
    '📦': 'shipping', '🔒': 'security private', '🌍': 'world', '☕': 'coffee', '📁': 'folder', '📂': 'folder',
    '🗂️': 'folders', '📝': 'notes writing', '📌': 'pin', '⭐': 'favorite', '❤️': 'love favorite', '🔥': 'hot',
    '🏥': 'health medical', '💊': 'health', '👶': 'kids', '🐱': 'pets', '🍳': 'recipes cooking', '🏡': 'home house',
    '🛠️': 'tools dev', '🐛': 'bugs', '📈': 'stocks growth', '🧘': 'wellness', '⚽': 'sports', '🏀': 'sports',
    '🗳️': 'politics', '🔗': 'links', '📱': 'phone mobile apps', '☁️': 'cloud', '🧑‍💻': 'dev',
}
groups = {k: [] for k, _, _ in ORDER}
for e in emoji:
    words = name(e) + (' ' + ALIASES[e] if e in ALIASES else '')
    groups[group(e)].append([e, words])
# Faces before hearts and the rest.
groups['smileys'].sort(key=lambda x: (0 if 'face' in x[1] and ord(x[0][0]) > 0xFFFF else 1 if 'face' in x[1] else 2))

if '--check' in sys.argv:
    for k, title, _ in ORDER:
        print(f'== {title} ({len(groups[k])})'); print(''.join(e for e, _ in groups[k]))
    sys.exit()

data = [[title, icon, groups[k]] for k, title, icon in ORDER]
js = ("'use strict';\n// Every standard single emoji with its Unicode name, in groups for the folder\n"
      "// icon picker. Generated from Unicode 16 data (Node's RGI_Emoji property and\n"
      "// Python's unicodedata names); flags and multi-part emoji are left out.\n"
      "const EMOJI_GROUPS = " + json.dumps(data, ensure_ascii=False, separators=(',', ':')) + ";\n")
open(sys.argv[1], 'w').write(js)
print(len(js.encode()), 'bytes')
