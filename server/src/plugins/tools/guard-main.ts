// Started by Corpo for each container: node guard-main.ts '<plan as JSON>'. There is no key in the plan, because others can see it.
import { guard, type GuardPlan } from './guard.ts'

guard(JSON.parse(process.argv[2]!) as GuardPlan)
