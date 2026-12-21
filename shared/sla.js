import { priorities } from './workflow.js'

export const defaultHours = Object.freeze({ P1: 1, P2: 4, P3: 12, P4: 24 })
export const maxHours = 168

export function targetError(hours) {
  let previous
  for (const priority of Object.keys(priorities)) {
    const value = hours[priority]
    if (!Number.isInteger(value) || value < 1 || value > maxHours) {
      return `Enter a whole number from 1 to ${maxHours} hours for ${priority}.`
    }
    if (previous && value < hours[previous]) {
      return `${priority} must have at least as much time as ${previous}.`
    }
    previous = priority
  }
  return ''
}
