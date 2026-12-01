/**
 * Offline fixture articles (`MOCK_SOURCES=true`). All URLs are on example.com; timestamps are
 * relative to "now" (`hoursAgo`), so the feed always looks recent.
 *
 * `availability` says how an article reaches the app:
 * - `feed`: already ingested when the app starts, and returned by the source's latest feed;
 * - `breaking`: only returned by the latest feed, so it appears after the first Refresh;
 * - `archive`: only returned by a keyword search, so it appears after a live fetch (`rare`).
 *
 * URL scenarios (see README "Mock scenarios"): `/paywall/`, `/longread/`, `/llm-quota/`,
 * `/llm-timeout/`, `/llm-invalid/`, plus one article without a snippet (422).
 */

export type FixtureAvailability = 'feed' | 'breaking' | 'archive';

export interface FixtureArticle {
  /** Path on example.com (no leading slash). */
  path: string;
  title: string;
  outlet: Outlet;
  hoursAgo: number;
  snippet: string | null;
  availability: FixtureAvailability;
}

export const OUTLETS = ['Northwind Herald', 'The Example Ledger', 'Example Tech Review'] as const;
export type Outlet = (typeof OUTLETS)[number];

const [HERALD, LEDGER, TECH] = OUTLETS;

const feed = (
  hoursAgo: number,
  outlet: Outlet,
  path: string,
  title: string,
  snippet: string | null,
  availability: FixtureAvailability = 'feed',
): FixtureArticle => ({ path, title, outlet, hoursAgo, snippet, availability });

const breaking = (hoursAgo: number, outlet: Outlet, path: string, title: string, snippet: string) =>
  feed(hoursAgo, outlet, path, title, snippet, 'breaking');

const archive = (hoursAgo: number, outlet: Outlet, path: string, title: string, snippet: string) =>
  feed(hoursAgo, outlet, path, title, snippet, 'archive');

/** `mock-wire` (Mock Newswire): general news, snippets only. */
export const WIRE_ARTICLES: FixtureArticle[] = [
  breaking(
    0.1,
    HERALD,
    'northwind-herald/breaking/power-restored',
    'Power restored to 20,000 homes after overnight outage',
    'Crews worked through the night to repair a damaged substation. Officials praised the quick recovery.',
  ),
  feed(
    1,
    HERALD,
    'northwind-herald/bridge-reopens',
    'Riverside bridge reopens after two-year renovation',
    'The bridge reopened to traffic on Monday, ahead of schedule. Commuters praised the new cycle lanes.',
  ),
  feed(
    2,
    HERALD,
    'northwind-herald/city-opens-solar-library',
    'Riverton opens its first solar-powered public library',
    'The new library runs entirely on rooftop solar panels and was praised by residents as a success for the city climate plan. Officials expect energy savings to boost the culture budget.',
  ),
  feed(
    6,
    HERALD,
    'paywall/northwind-herald/central-bank-rates',
    'Central bank holds interest rates steady, signals patience',
    'The central bank left its benchmark rate unchanged at 3.5 percent and said it would review the data at its next meeting.',
  ),
  feed(
    8,
    HERALD,
    'longread/northwind-herald/drought-farming',
    'Long read: how drought is reshaping farming in the valley',
    'Farmers face a third year of drought. Some report crop losses, while others see gains from new irrigation techniques and drought-resistant seeds.',
  ),
  feed(
    10,
    HERALD,
    'northwind-herald/underdogs-win-final',
    'Underdogs win the regional football final in extra time',
    null,
  ),
  feed(
    11,
    HERALD,
    'llm-quota/northwind-herald/council-budget',
    'Council agrees budget with extra money for parks',
    'Councillors approved the budget after a long debate. Park maintenance and street lighting get more funding next year.',
  ),
  feed(
    14,
    HERALD,
    'northwind-herald/hospital-wait-times',
    'Hospital wait times fall for third month in a row',
    'Health officials credit extra weekend clinics for the improvement, though staff shortages remain a concern.',
  ),
  feed(
    23,
    HERALD,
    'northwind-herald/marathon-record',
    'Course record falls at the city marathon',
    'The winner finished in 2:04:11, beating the previous course record by 40 seconds in cool conditions.',
  ),
  feed(
    30,
    HERALD,
    'northwind-herald/rare-bird-sighting',
    'Rare bird spotted in the wetlands for the first time in decades',
    'Birdwatchers travelled from across the region after a bittern was seen near the reservoir.',
  ),
  feed(
    41,
    HERALD,
    'northwind-herald/library-hours-extended',
    'Public libraries extend evening hours this winter',
    'The council approved funding to keep branches open until 9pm, a boost for students during exams.',
  ),
  feed(
    47,
    HERALD,
    'northwind-herald/fishing-quotas',
    'Fishing quotas cut again amid stock concerns',
    'Regulators announced cuts to cod quotas. Fishing crews warn the decision could cost jobs along the coast.',
  ),
  feed(
    52,
    HERALD,
    'northwind-herald/transit-vote',
    'City council schedules vote on new transit routes',
    'The council will vote next month on a proposal to add three bus routes. Public comment is open until the end of the week.',
  ),
  feed(
    84,
    HERALD,
    'northwind-herald/school-meals',
    'Free school meals expanded to all primary pupils',
    'Parents and teachers praised the plan, which officials expect to improve attendance and concentration.',
  ),
  feed(
    130,
    HERALD,
    'northwind-herald/stadium-plan-approved',
    'New stadium plan approved despite traffic worries',
    'The 40,000-seat stadium will open in 2029. Residents raised concern about parking and congestion.',
  ),
  feed(
    180,
    HERALD,
    'northwind-herald/tram-extension',
    'Tram line extension opens to the airport',
    'The new stretch cuts journey times to 25 minutes and is expected to boost tourism.',
  ),
  feed(
    280,
    HERALD,
    'northwind-herald/wind-farm-approved',
    'Offshore wind farm gets the green light',
    'The project will power 600,000 homes. Developers expect construction to create 2,000 jobs.',
  ),
  feed(
    430,
    HERALD,
    'northwind-herald/coach-resigns',
    'National team coach resigns after cup exit',
    'The coach stepped down a day after the team failed to qualify for the knockout stage.',
  ),
  feed(
    670,
    HERALD,
    'northwind-herald/flood-defences',
    'Flood defences completed ahead of winter storms',
    'The new barriers protect 4,000 homes. Engineers say they would have prevented last year’s damage.',
  ),
  archive(
    200,
    HERALD,
    'northwind-herald/archive/rare-disease-clinic',
    'New clinic opens for children with rare diseases',
    'Families previously travelled hundreds of miles for treatment. Doctors hope the clinic will improve early diagnosis.',
  ),
];

/** `mock-fulltext` (Mock Full-Text API): business news; every article comes with its full text. */
export const FULLTEXT_ARTICLES: FixtureArticle[] = [
  breaking(
    0.3,
    LEDGER,
    'ledger/breaking/merger-agreed',
    'Fabrikam and Tailspin agree merger terms',
    'The logistics firms confirmed an all-share deal that values the combined company at 4 billion.',
  ),
  feed(
    3,
    LEDGER,
    'ledger/contoso-ai-chip-results',
    'Contoso posts record AI chip revenue but announces layoffs',
    'Contoso reported record quarterly growth in its AI chip division while cutting 800 jobs.',
  ),
  feed(
    9,
    LEDGER,
    'llm-invalid/ledger/retail-sales-holiday',
    'Holiday retail sales beat forecasts as shoppers return',
    'Retail sales rose 4 percent year on year, with strong growth in online orders and electronics.',
  ),
  feed(
    16,
    LEDGER,
    'ledger/trade-talks-fail',
    'Trade talks fail to break deadlock over farm tariffs',
    'Negotiators left without a deal after two days. Exporters warn that the delay will mean losses.',
  ),
  feed(
    27,
    LEDGER,
    'ledger/climate-summit-deal',
    'Climate summit ends with a modest deal on methane',
    'Delegates agreed to cut methane emissions, though campaigners said the targets were too weak.',
  ),
  feed(
    60,
    LEDGER,
    'ledger/airline-fuel-costs',
    'Airline warns fuel costs will squeeze profits',
    'The carrier cut its full-year outlook and said ticket prices could rise as fuel costs climb.',
  ),
  feed(
    68,
    LEDGER,
    'ledger/rare-earth-mine',
    'Rare earth mine wins approval after long review',
    'The mine will supply metals used in magnets for wind turbines and electric motors.',
  ),
  feed(
    100,
    LEDGER,
    'ledger/milk-quota-scrapped',
    'Milk quota scheme scrapped after decade-long trial',
    'Farmers welcomed the change, though smaller dairies warn that prices could fall.',
  ),
  feed(
    150,
    LEDGER,
    'ledger/water-shortage',
    'Reservoir levels drop as dry spell continues',
    'Water companies urged customers to save water after the driest autumn in two decades.',
  ),
  feed(
    250,
    LEDGER,
    'ledger/central-bank-minutes',
    'Central bank minutes show split over next move',
    'Policymakers were divided on whether inflation had cooled enough to consider cutting rates.',
  ),
  feed(
    340,
    LEDGER,
    'ledger/small-business-loans',
    'Small businesses report tighter access to loans',
    'A survey found one in three firms had a loan application declined, up from one in five last year.',
  ),
  feed(
    400,
    LEDGER,
    'ledger/market-recovery',
    'Markets extend recovery as inflation cools',
    'Stock markets posted gains for a fourth straight week as inflation data came in lower than expected, fuelling hopes of a soft landing.',
  ),
  feed(
    550,
    LEDGER,
    'ledger/coffee-prices',
    'Coffee prices hit a ten-year high',
    'Poor harvests in key growing regions pushed prices up, and roasters warn shoppers will pay more.',
  ),
  feed(
    630,
    LEDGER,
    'ledger/office-vacancies',
    'Office vacancies climb as hybrid work sticks',
    'Vacancy rates reached 18 percent, and landlords are converting older buildings into flats.',
  ),
];

/**
 * `mock-feed` (Mock RSS Feed): tech news. Its latest feed always fails (the failing source of a
 * Refresh) and its search fails when the query contains `fail`.
 */
export const FEED_ARTICLES: FixtureArticle[] = [
  feed(
    4,
    TECH,
    'tech-review/browser-privacy-update',
    'Major browser update blocks third-party cookies by default',
    'The update limits cross-site tracking. Advertisers warn of revenue losses while privacy groups welcome the change.',
  ),
  feed(
    5,
    TECH,
    'llm-timeout/tech-review/ai-assistant-launch',
    'Startup launches an AI assistant for small shops',
    'The assistant answers customer questions and manages stock. The founders said it was trained on retail data.',
  ),
  feed(
    12,
    TECH,
    'tech-review/open-source-ai-model?utm_source=rss',
    'Volunteers release open-source AI model for rare languages',
    'A volunteer group released an open-source language model covering 40 rare languages, a breakthrough that linguists say could improve access to education.',
  ),
  feed(
    20,
    TECH,
    'tech-review/data-breach-retailer',
    'Retailer confirms data breach affecting loyalty members',
    'The retailer said attackers accessed names and emails of loyalty program members. Regulators have opened an inquiry amid growing concern.',
  ),
  feed(
    36,
    TECH,
    'tech-review/quantum-startup-funding',
    'Quantum computing startup raises new funding round',
    'The company plans to double its research staff and expects its next chip to improve error rates.',
  ),
  feed(
    75,
    TECH,
    'tech-review/satellite-launch-failure',
    'Satellite lost after launch failure over the Atlantic',
    'The rocket’s second stage shut down early. The operator said the satellite was insured.',
  ),
  feed(
    110,
    TECH,
    'tech-review/smartphone-repair-law',
    'Right-to-repair law requires spare parts for seven years',
    'Manufacturers must supply parts and manuals, a win for repair shops and consumers.',
  ),
  feed(
    220,
    TECH,
    'tech-review/cloud-outage',
    'Cloud outage takes down popular apps for hours',
    'A configuration error caused a regional outage. The provider apologised and promised a full review.',
  ),
  feed(
    370,
    TECH,
    'tech-review/vaccine-trial',
    'Malaria vaccine trial shows promising results',
    'Researchers reported a 70 percent reduction in cases among children, calling it a breakthrough.',
  ),
  feed(
    470,
    TECH,
    'tech-review/ev-battery-plant',
    'Electric vehicle battery plant to open next year',
    'The factory will produce batteries for 300,000 cars a year and create 1,500 jobs.',
  ),
  feed(
    700,
    TECH,
    'tech-review/space-telescope',
    'Space telescope captures the most distant galaxy yet',
    'Astronomers say the galaxy formed just 300 million years after the Big Bang.',
  ),
];

/**
 * `mock-gnews` (Mock GNews): one top headline (`breaking`); everything else is `archive` and only
 * shows up after a live fetch. Its search fails with "GNews daily limit reached" when the query
 * contains `quota`.
 */
export const GNEWS_ARTICLES: FixtureArticle[] = [
  breaking(
    0.5,
    TECH,
    'tech-review/gnews/chip-export-rules',
    'New export rules for advanced chips take effect',
    'Manufacturers need a licence to ship the fastest processors abroad. Industry groups warn of lost sales.',
  ),
  archive(
    18,
    TECH,
    'tech-review/gnews/rare-languages-dictionary',
    'Online dictionary adds 12 rare languages spoken by fewer than 1,000 people',
    'Linguists recorded native speakers over three years. The project hopes to improve teaching in local schools.',
  ),
  archive(
    95,
    HERALD,
    'northwind-herald/gnews/rare-coin-auction',
    'Rare medieval coin sells for a record price at auction',
    'The silver penny was found by a metal detectorist in a field outside the town last spring.',
  ),
  archive(
    160,
    LEDGER,
    'ledger/gnews/rare-whisky-market',
    'Collectors drive prices of rare whisky to new highs',
    'Auction houses reported strong growth in sales, though analysts warn the market could cool.',
  ),
  archive(
    320,
    LEDGER,
    'ledger/gnews/export-quota-dispute',
    'Steel export quota dispute heads to arbitration',
    'Both governments said they hoped for a quick ruling. Producers warn of losses if the quota stays.',
  ),
  archive(
    500,
    TECH,
    'tech-review/gnews/server-failure-airline',
    'Server failure grounds flights for three hours',
    'The airline said a hardware fault, not a cyber attack, caused the delay. Passengers faced long queues.',
  ),
];

/** The full text `mock-fulltext` sends with each article (short, but more than the snippet). */
export const fullTextFor = (a: Pick<FixtureArticle, 'title' | 'snippet'>) =>
  `${a.title}. ${a.snippet ?? ''} ` +
  'The report includes comments from officials, analysts and people directly affected. ' +
  'Further details are expected to be published in the coming days. ' +
  'This is fixture text from the mock full-text source.';
