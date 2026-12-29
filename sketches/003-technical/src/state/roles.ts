import type { Dept } from './types'

export const depts: Dept[] = ['Research', 'Product', 'Design', 'Engineering', 'Marketing']
export interface Role { look: string, name: string, dept: Dept, line: string, instructions: string, plugins: string[], perTask: number, perDay: number }

/** Ready roles. The last one is empty: the owner writes it. */
export const roles: Role[] = [
  { look: 'video', name: 'Video Editor', dept: 'Marketing', line: 'Cuts recordings into short clips.', instructions: 'Keep clips under one minute. Start with the most useful moment, not with a title.\n\nMake one version for phones and one for the page.', plugins: ['file-store', 'page-camera'], perTask: 20, perDay: 60 },
  { look: 'analyst', name: 'Data Analyst', dept: 'Research', line: 'Turns numbers into one clear answer.', instructions: 'Answer the question first, then show the numbers. One chart for each point.\n\nSay how sure you are.', plugins: ['file-store', 'page-analytics'], perTask: 15, perDay: 60 },
  { look: 'tester', name: 'Page Tester', dept: 'Engineering', line: 'Tries to break pages before visitors do.', instructions: 'Use the page like a person in a hurry. Try wrong input, a slow network and only a keyboard.\n\nReport what you did, what happened and what you expected.', plugins: ['file-store', 'page-tester', 'page-camera'], perTask: 15, perDay: 90 },
  { look: 'support', name: 'Support Writer', dept: 'Product', line: 'Answers questions in plain words.', instructions: 'Answer in the first line. Then the steps, at most five.\n\nWhen you do not know, say so and ask.', plugins: ['file-store', 'web-search'], perTask: 10, perDay: 60 },
  { look: 'custom', name: '', dept: 'Research', line: '', instructions: '', plugins: ['file-store'], perTask: 15, perDay: 60 },
]
