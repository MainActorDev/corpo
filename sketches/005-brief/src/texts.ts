// The words of the sample briefs. Every source, place and person is invented, and every address ends in ".example".
import type { BriefInfo, BriefMark, BriefStory, StoryMark } from '../../../server/src/api-types.ts'

export type Words = Pick<BriefInfo, 'title' | 'intro' | 'failed'> & { stories: Omit<BriefStory, 'nr'>[], mark: BriefMark | null }
const SITES: Record<string, string> = {
  'Leafpost': 'leafpost.example', 'Bench and Soil': 'www.benchandsoil.example', 'Council Letter': 'news.councilletter.example', 'Shopkeeper Weekly': 'shopkeeperweekly.example', 'Seed Notes': 'seednotes.example',
}
export const feeds = Object.values(SITES).map(s => `https://${s}/feed.xml`)
const PLANTS = 'Balcony plants'
const SHOPS = 'Rules for small shops'
const story = (source: string, topic: string, title: string, text: string, why: string, mark: StoryMark | null = null): Words['stories'][number] =>
  ({ title, source, topic, text, why, mark, address: `https://${SITES[source]}/2027/${title.toLowerCase().replace(/[^a-z0-9]+/g, '-').split('-').slice(0, 7).join('-')}` })
const brief = (title: string, intro: string, mark: BriefMark | null, stories: Words['stories'], failed: Words['failed'] = []): Words => ({ title, intro, mark, stories, failed })

export const today = (): Words => brief('New parcel labels from March, and a tomato for small pots', 'One rule changes how you send plants. The rest is good news for shade and small pots.', null, [
  story('Council Letter', SHOPS, 'Parcels with living plants need a new label from 1 March', 'The council has published the final text of the plant parcel rule. Every parcel with a living plant must show the name of the plant and the day it was packed. Shops with fewer than ten people get three more months.', 'You send plants by post, so the label in your packing list needs two more lines before summer.'),
  story('Leafpost', PLANTS, 'A tomato that stays under 40 centimetres', 'The growers at Low Field have shown a tomato for pots of 5 litres. In their test it gave 1.8 kilograms on a balcony that faces west. Seeds go on sale on 20 January.', 'It fits your balcony set, which has no tomato that stays this small.'),
  story('Bench and Soil', PLANTS, 'Peat-free soil now costs the same as soil with peat', 'Three makers have lowered the price of their peat-free soil. A bag of 20 litres costs as much as the usual one since this week. The makers say that the price holds until autumn.', 'You can change the soil in your sets without a higher price.'),
  story('Shopkeeper Weekly', SHOPS, 'Small shops may show one price for a set', 'A set may have one price on the shelf when a list with the single prices lies next to it. Until now each part needed its own sign. The rule counts from today.', 'The signs for your balcony sets can become simpler this week.'),
])

const older: Words[] = [
  brief('What changed on 1 January for small shops', 'Two rules start today, and both are small.', 'useful', [
    story('Council Letter', SHOPS, 'Receipts may be sent by mail without asking first', 'Shops may send a receipt by mail when the customer gave the address for the order. Paper is needed only when somebody asks for it.', 'You can switch off the printer for orders from the website.', 'more'),
    story('Council Letter', SHOPS, 'The fee for a stall on the market stays the same', 'The fee for a stall stays at last year\'s price until June. The council will decide again in May.', 'Your plan for the spring market still fits.'),
    story('Seed Notes', PLANTS, 'Why old seeds fail in January', 'Seed Notes put 400 old seeds in soil at 12 degrees. Only one in five came up. At 18 degrees it was one in two.', 'A note about warmth on the seed bags would save your customers some trouble.'),
  ]),
  brief('Cold nights until Tuesday', 'A short brief, because little was published.', null, [
    story('Leafpost', PLANTS, 'Fleece helps more than a move indoors', 'A test on 30 balconies compared fleece with a warm room. Plants under fleece lost fewer leaves, because the air in a room is dry.', 'Good advice for the page about winter, and you sell fleece.'),
    story('Shopkeeper Weekly', SHOPS, 'Longer time to give back gifts', 'Many shops give their customers until 20 January to bring back a gift. It is a custom and not a rule.', 'Customers may ask you about it in the first week of the year.', 'less'),
  ]),
  brief('A new test for plant pots', 'Three stories, and one of them is about your pots.', 'useful', [
    story('Bench and Soil', PLANTS, 'Clay pots lose twice as much water as glazed ones', 'Bench and Soil weighed 24 pots for two weeks. Clay pots without a glaze lost 210 millilitres a day, glazed ones 100.', 'It explains why customers ask for a pot that needs less water.', 'more'),
    story('Seed Notes', PLANTS, 'Basil that stands the cold', 'A new basil kept its leaves at 6 degrees for three nights. It tastes milder than the usual one.', 'It could go on sale three weeks earlier than your basil.'),
    story('Council Letter', SHOPS, 'The council asks shops about parking', 'Shops can say until 31 January how many places to park they need. The form has six questions.', 'Your customers carry heavy bags, so an answer may be worth ten minutes.'),
  ]),
  brief('Two stories about soil', 'Both come from one test.', 'not useful', [
    story('Bench and Soil', PLANTS, 'Coffee grounds do little for pots', 'Pots with coffee grounds grew as well as pots without. The grounds also brought small flies.', 'You can leave the tip out of your newsletter.', 'less'),
    story('Bench and Soil', PLANTS, 'Old soil can be used again', 'Soil from last summer worked as well as new soil when a third of compost was mixed in.', 'It is an honest tip that saves your customers money.'),
  ]),
  brief('More room for plants in front of shops', 'The best story is about the street in front of your door.', 'useful', [
    story('Council Letter', SHOPS, 'Plants may stand 60 centimetres in front of a shop', 'Shops may put pots up to 60 centimetres in front of the wall without a permit. Two metres must stay free for people who walk.', 'You could show the balcony sets outside from March.', 'more'),
    story('Leafpost', PLANTS, 'Ivy is the best plant for a dark corner', 'Leafpost kept 12 plants in a corner without sun for a year. Ivy, fern and one kind of sedge looked well at the end.', 'These three would make a set for a north side.'),
    story('Shopkeeper Weekly', SHOPS, 'Card payments get a little cheaper', 'The fee for small payments falls by a tenth in February. Nothing has to be done for it.', 'It saves you a small sum each month.'),
  ]),
  brief('A quiet Sunday', 'Only one story was worth your time.', null, [
    story('Seed Notes', PLANTS, 'Chilli seeds can start now', 'Chilli needs up to 12 weeks before it can stand outside. Who starts at the end of December has fruit in July.', 'A good moment to put chilli seeds on the first page of the shop.'),
  ]),
  brief('The first brief', 'Two topics, three stories. Say what you like, and the next one follows.', 'useful', [
    story('Leafpost', PLANTS, 'The plants that people looked for this year', 'Leafpost counted what its readers looked for. Herbs came first, then tomatoes, then plants for shade.', 'You have sets for the first two and none for shade.', 'more'),
    story('Shopkeeper Weekly', SHOPS, 'What a small shop must keep for ten years', 'Bills and books must be kept for ten years, letters for six. A copy on a computer is enough.', 'You can throw away the letters from 2019 and before.'),
    story('Council Letter', SHOPS, 'No new rules before January', 'The council closes until 4 January. Rules that were decided before start on time.', 'Nothing to do until the new year.'),
  ]),
]
/** Newest first. */
export const olderWords = (): Words[] => structuredClone(older)

export const quiet = (): Words => brief('Nothing important today', 'The feeds had 11 new entries. None of them changes anything for your shop, so this brief has no stories.', null, [])

export const withFailed = (): Words => ({ ...today(), failed: [{ address: 'https://seednotes.example/feed.xml', why: 'the site did not answer in time' }] })

export const five = (): Words => brief('Five long stories about spring', 'Much was published before the weekend. The first story needs a decision from you, the others can wait.', null, [
  story('Council Letter', SHOPS, 'The spring market moves to the square at the river, and stalls must be booked until 15 January', 'The old square gets new pipes from February to June, so the spring market moves to the square at the river. There is room for 80 stalls, 20 fewer than before. Shops that had a stall last year can keep it when they book until 15 January. After that day the places go to new shops. The fee stays the same, but each stall must bring its own table, because the council cannot store its tables there. Water is available at two points, and cars can stop for 15 minutes to unload.', 'You had a stall last year, and you lose the right to it when you do not book in the next 13 days.'),
  story('Leafpost', PLANTS, 'A year on one balcony: what grew, what died and what it cost', 'A reader of Leafpost wrote down every litre of water and every coin for a balcony of 6 square metres. Herbs paid for themselves after nine weeks. Tomatoes did so only because a neighbour gave the seeds. Flowers cost the most and were the reason why she went outside every day. Of 31 plants, 22 were alive in December. Most of the others died in one hot week in July, when nobody gave water for three days. She would buy fewer and larger pots next time.', 'It is the best answer so far to the question that your customers ask most: what does it cost?'),
  story('Bench and Soil', PLANTS, 'Ten watering helpers in a test of four weeks', 'Bench and Soil left ten helpers alone with the same plants for four weeks. Three kept all plants alive: a box with a wick, a clay cone with a bottle, and a small pump with a timer. Four gave too much water in the first days and nothing later. The pump was the most expensive one and also the loudest. The wick costs least, but it must stand below the pot, which needs room. None of the helpers worked when the soil was already dry at the start.', 'You sell two of the ten, and one of them failed. The test names it.'),
  story('Shopkeeper Weekly', SHOPS, 'How six small shops count what they have, without a new program', 'Six shops show how they count their goods. Two use paper and need an evening a week. Three use a table on the computer and count one shelf each day, so that all of it is counted once a month. One counts only what sells fast and guesses the rest. All six say that the day matters more than the tool: who counts on a fixed day finds mistakes early. The article has the table of one shop, and anyone may copy it.', 'You planned to look at this in January. The table could save you the first step.'),
  story('Seed Notes', PLANTS, 'Seeds for shade: a list of 14 that came up without sun', 'Seed Notes put 40 kinds of seeds on a balcony that faces north. Fourteen of them came up and looked well after ten weeks, among them parsley, chard, two kinds of lettuce and a small strawberry. They grew more slowly than in the sun, by about a third. Seeds that need light to start did not come up at all. The list names the makers of the seeds, and most bags cost less than three coins.', 'A set for shade is still missing in your shop, and this list is nearly one.'),
])

/** As long as the API lets each text be, with words that have no place to break. */
const fill = (start: string, max: number): string => { let t = start; while (t.length < max) t += ' and it goes on with more words than anybody needs'; return t.slice(0, max - 1).trimEnd() + '.' }
const WORD = 'Balkonpflanzenbewaesserungsanlagenverordnungsentwurf'
export const longWord = (max: number): string => WORD.repeat(Math.ceil(max / WORD.length)).slice(0, max)
export const longest = (): Words => brief(`${longWord(70)} ${fill('is the title', 48)}`, fill('This intro is as long as it may be', 400), null, Array.from({ length: 10 }, (_, i) => ({
  title: i === 1 ? longWord(200) : fill(`Story ${i + 1} has a title of two hundred characters`, 200), address: `https://${`${longWord(60).toLowerCase()}.`.repeat(3)}example/${'a-long-path/'.repeat(140)}`,
  source: i % 2 ? longWord(80) : fill('A source with a long name', 80), topic: i % 2 ? longWord(60) : fill('A topic with a long name', 60),
  text: i === 1 ? longWord(800) : fill('What happened takes eight hundred characters to tell', 800), why: i === 1 ? longWord(300) : fill('Why it matters takes three hundred', 300), mark: i === 0 ? 'more' : null,
})), [{ address: `https://${longWord(50).toLowerCase()}.example/${longWord(300)}`, why: 'the site sent something that is not a feed, and nobody knows why' }])

/** The brief of the second project. */
export const second = (): Words => brief('Two boats with room in February', 'For the plan of your deliveries.', null, [
  story('Shopkeeper Weekly', 'Deliveries', 'The boat on Thursday takes small loads again', 'Loads below 200 kilograms can go on the Thursday boat again. They must be at the harbour at noon the day before.', 'Your spring order is 140 kilograms, so it fits.'),
  story('Council Letter', 'Deliveries', 'The harbour road is closed for two days', 'The road is closed on 12 and 13 January. Trucks can use the road at the mill.', 'One of your deliveries falls on the 13th.'),
])
