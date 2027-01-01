import { METHODS, ORDER } from '../api'
import { Card, Key } from '../parts/ui'

const GOOD: Record<string, [string, string, string]> = { grid: ['One or two settings, and every trial is cheap.', 'With five settings and 24 trials, each setting gets only two or three values.', 'All trials at the same time.'], random: ['Many settings, many computers, or a first look.', 'It learns nothing from its own results.', 'All trials at the same time.'], bayes: ['Trials that take minutes or hours, and up to about ten settings.', 'It needs some trials before it learns, and it can lose its way when the results are noisy.', 'One after the other, or several separate runs.'] }
const WORDS: [string, string][] = [
  ['Setting', 'A number that is chosen before the training, such as the learning rate. Also called hyperparameter.'], ['Trial', 'One set of settings, measured with three folds: train on two parts, test on the third, three times. With a time column, every test part is newer than its training part.'], ['Run', 'One complete search from the first to the last trial. Searches with luck in them need several runs for a fair picture.'],
  ['Share of the gain', 'How far a search has come from a typical random guess (0%) to the best result of all trials in the race (100%).'], ['Efficiency', 'The average share of the gain over all steps. A search that finds good settings early gets a high value.'], ['Expected improvement', 'How much better than the best a new trial will be on average, given what the Bayesian search believes.'],
  ['Log loss', 'Judges the chances of a model. Being sure and wrong costs the most.'], ['RMSE', 'The typical distance between prediction and truth. Large mistakes count more.'],
]
export default function Handbook() {
  return <div className="stack"><div className="grid three">{ORDER.map((m) => <Card key={m} className={`score m-${m}`}><Key m={m} long /><p>{METHODS[m].what}</p><h3>Good for</h3><p>{GOOD[m][0]}</p><h3>Weak point</h3><p>{GOOD[m][1]}</p><h3>Side by side</h3><p>{GOOD[m][2]}</p></Card>)}</div>
    <Card title="How a race is kept fair"><ol className="rules"><li>Every search gets the same number of trials, the same rows, and the same folds.</li><li>A Bayesian run begins with the same settings as a random run. Only what it does afterwards makes a difference.</li><li>The order of grid and random trials is luck. Their curves are the exact average over all orders.</li><li>One quarter of the rows is locked away. Only the winners and the usual settings are measured there, once.</li><li>Every trial uses one core, so the computing times can be compared.</li></ol></Card>
    <Card title="Words"><dl className="words">{WORDS.map(([t, d]) => <div key={t}><dt>{t}</dt><dd>{d}</dd></div>)}</dl></Card></div>
}
