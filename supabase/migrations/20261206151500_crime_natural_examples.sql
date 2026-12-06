-- Refresh repetitive Crime pack examples without changing canonical identity or learner history.
-- Exact authored content match protects personal edits and independently authored senses.
WITH corrections(term, part_of_speech, definition_en, old_example, new_example) AS (
 VALUES
 ('gun crime', 'noun phrase', 'Criminal activity involving firearms.', 'The report compares gun crime across several cities.', 'Parents are worried about gun crime in their neighbourhood.'),
 ('crime rate', 'noun phrase', 'The level of recorded crime in relation to a population over a stated period.', 'The report compares the crime rate in two districts.', 'Before renting the flat, I checked the local crime rate.'),
 ('theft', 'noun', 'The act of taking another person''s property without permission and intending to keep it.', 'The shop reported the theft of several laptops.', 'The theft of my bicycle left me without a way to get to work.'),
 ('burglary', 'noun', 'Entering a building unlawfully to steal or commit another crime; precise legal definitions vary.', 'The family reported a burglary while they were away.', 'After a burglary next door, we decided to install a better lock.'),
 ('property crime', 'noun phrase', 'An offence directed mainly at property, such as theft or criminal damage.', 'The report separates property crime from offences against people.', 'Most property crime in the area involves damage to cars or theft from vehicles.'),
 ('assault', 'noun / verb', 'A physical attack or an unlawful threat of violence; also a verb meaning to attack someone.', 'The witness reported an assault outside the station.', 'He was treated in hospital following an assault outside a nightclub.'),
 ('abduction', 'noun', 'The unlawful taking of a person away, usually by force or deception.', 'The family reported the child''s abduction immediately.', 'The child''s abduction left the whole community deeply worried.'),
 ('abduct', 'verb', 'To take someone away unlawfully, often using force or deception.', 'The report described an attempt to abduct a witness.', 'The plot follows a gang that tries to abduct a businessman.'),
 ('terrorist', 'noun', 'A person involved in violent or threatening acts intended to spread terror for political or similar aims.', 'The report described the arrest of a suspected terrorist.', 'The film tells the story of a man wrongly suspected of being a terrorist.'),
 ('drug dealing', 'noun phrase', 'Selling illegal drugs, particularly to individual buyers.', 'Residents reported suspected drug dealing near the station.', 'Drug dealing near the school made parents concerned about their children''s safety.'),
 ('juvenile offender', 'noun phrase', 'A young person who has committed an offence and is treated as a juvenile by the relevant legal system.', 'The court considered support available to a juvenile offender.', 'A juvenile offender may need support as well as punishment.'),
 ('juvenile delinquent', 'noun phrase', 'A young person who repeatedly behaves illegally or antisocially; the term can sound judgemental.', 'The report questioned the label juvenile delinquent and focused on support.', 'Calling a teenager a juvenile delinquent can make it harder for them to rebuild their life.'),
 ('armed criminal', 'noun phrase', 'An offender carrying or using a weapon.', 'The witness reported seeing an armed criminal near the bank.', 'The shop closed early after an armed criminal threatened a member of staff.'),
 ('evidence', 'noun', 'Information, objects or testimony used to support or challenge a claim. Usually uncountable in this sense.', 'The court considered the evidence carefully.', 'There wasn''t enough evidence to prove who had broken the window.'),
 ('dna evidence', 'noun phrase', 'Information from the analysis of genetic material used to help establish facts.', 'The court considered DNA evidence alongside witness accounts.', 'New DNA evidence helped clear a man who had been wrongly convicted.'),
 ('witness a crime', 'verb phrase', 'To see a criminal act happening.', 'Anyone who happens to witness a crime should report what they saw.', 'Would you know what to do if you happened to witness a crime?'),
 ('previously convicted', 'adjective phrase', 'Having been formally found guilty of an offence on an earlier occasion.', 'The report referred to a previously convicted offender.', 'The company refused to hire someone who had been previously convicted of fraud.'),
 ('life sentence', 'noun phrase', 'A sentence of imprisonment for life, with any possibility of release depending on the legal system.', 'The report stated that the offender had received a life sentence.', 'He received a life sentence after being found guilty of murder.'),
 ('custodial penalty', 'noun phrase', 'A punishment that involves detention or imprisonment.', 'The court considered whether a custodial penalty was necessary.', 'A custodial penalty can have a major impact on an offender''s family.'),
 ('prison overcrowding', 'noun phrase', 'A situation in which a prison holds more people than its intended capacity.', 'The report highlighted the effects of prison overcrowding.', 'Prison overcrowding makes it harder to provide adequate healthcare and education.'),
 ('institute a policy', 'verb phrase', 'To establish and begin using an official plan or procedure. Institute a policy is more natural than institute a law.', 'The organisation decided to institute a policy for reporting misconduct.', 'The company plans to institute a policy that protects employees who speak up.'),
 ('bail', 'noun', 'Temporary release from custody while a case proceeds, often under conditions or with money pledged.', 'The court considered the application for bail.', 'She was released on bail while awaiting her trial.'),
 ('shocking', 'adjective', 'Causing surprise, distress or offence because something is unexpected or unacceptable.', 'The report contained shocking accounts of abuse.', 'It was shocking to discover how easily someone had accessed my bank account.'),
 ('concerning', 'adjective', 'Giving a reason for concern or careful attention.', 'The officer identified several concerning gaps in the report.', 'The rise in bicycle theft is particularly concerning for local students.'),
 ('online scam', 'noun phrase', 'A dishonest scheme carried out over the internet to obtain money or information.', 'The buyer reported an online scam to the platform.', 'My aunt lost money in an online scam after receiving a fake delivery message.'),
 ('blackmail', 'noun / verb', 'Demanding money or another benefit by threatening to reveal damaging information; also the verb for doing this.', 'The victim reported the blackmail to the police.', 'She refused to give in to blackmail and asked someone she trusted for help.'),
 ('extortion', 'noun', 'Obtaining money or another advantage through force, threats or coercion.', 'The business owner reported an attempt at extortion.', 'The restaurant owner received threatening messages as part of an extortion attempt.'),
 ('harassment', 'noun', 'Repeated unwanted behaviour that intimidates, humiliates or seriously bothers someone.', 'The workplace introduced a clear process for reporting harassment.', 'Everyone deserves to work in an environment free from harassment.')
)
UPDATE public.lexemes AS l SET example_sentence=c.new_example
FROM corrections AS c
WHERE l.term=c.term AND l.part_of_speech=c.part_of_speech
  AND l.definition_en=c.definition_en AND l.example_sentence=c.old_example
  AND l.provenance IN ('authored','topic_pack')
  AND l.verification_status='verified';
