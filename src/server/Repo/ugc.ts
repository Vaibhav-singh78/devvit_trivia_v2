export type DomainSubmission = {
  username: string | null;
  title: string;
  desc: string;
  parentTitle: string | null;
};

export type SetSubmission = {
  username: string | null;
  title: string;
  desc: string;
  domainTitle: string | null;
};

export type QuestionSubmission = {
  username: string | null;
  setTitle: string | null;
  question: string;
  options: string[];
  correct: string;
};

const attribution = (username: string | null): string =>
  username !== null && username !== '' ? ` by u/${username}` : '';

export const formatDomainSubmission = (input: DomainSubmission): string => {
  const lines: string[] = [`**New quiz category${attribution(input.username)}**`, ''];
  lines.push(`**${input.title}**`);
  if (input.parentTitle !== null && input.parentTitle !== '') {
    lines.push(`Sub-category of *${input.parentTitle}*`);
  }
  if (input.desc !== '') {
    lines.push(input.desc);
  }
  return lines.join('\n');
};

export const formatSetSubmission = (input: SetSubmission): string => {
  const lines: string[] = [`**New question set${attribution(input.username)}**`, ''];
  lines.push(`**${input.title}**`);
  if (input.domainTitle !== null && input.domainTitle !== '') {
    lines.push(`Category: *${input.domainTitle}*`);
  }
  if (input.desc !== '') {
    lines.push(input.desc);
  }
  return lines.join('\n');
};

export const formatQuestionSubmission = (input: QuestionSubmission): string => {
  const lines: string[] = [`**New quiz question${attribution(input.username)}**`, ''];
  if (input.setTitle !== null && input.setTitle !== '') {
    lines.push(`Set: *${input.setTitle}*`, '');
  }
  lines.push(input.question, '');
  input.options.forEach((option, index) => {
    lines.push(`${String.fromCharCode(65 + index)}. ${option}`);
  });
  lines.push('', `Correct answer: >!${input.correct}!<`);
  return lines.join('\n');
};
