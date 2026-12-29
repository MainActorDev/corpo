/** The server or a command cannot start. The message is plain English for the owner, and nothing else is printed. */
export class Refusal extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'Refusal'
  }
}
