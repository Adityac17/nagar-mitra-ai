# Problem canvas - NagarMitra

Case Study 140, Variant E (Patna). Business question: Can replies quote the official notice text correctly?

| Cell | Content |
|---|---|
| User | Municipal grievance officers and zone-office staff in Patna who answer about 900 grievances a month (about 30 a day). Second-level user: senior officers who receive sensitive cases. End beneficiary: the citizen who gets a correct, polite reply in their own language. |
| Input | A free-text citizen grievance in English, Hindi, Hinglish or Bhojpuri (up to 1,000 characters, phone numbers and emails masked), plus the official notices of the municipality (each line available in English and Hindi), the ward table and the routing rule table. All data is synthetic. |
| Output | A routed ticket (department, zone office, priority, SLA hours, escalation target, rules fired) and a short draft reply in the citizen's language that cites one notice line, quotes it exactly, and carries a transparency line. An officer approves, edits or rejects every reply. |
| Pain point | Officers copy notice text by hand and sometimes paraphrase it wrongly. Grievances in Hindi, Hinglish and Bhojpuri are routed slower. Risky cases (live wires, sewage, bribe demands) can be buried in the queue. Replies speak for the municipality, so a wrong date or an invented promise causes real harm. |
| Success measure | Numeric targets: (1) at least 90% correct department; (2) at least 95% exact notice quotes before the gate and 100% after the gate; (3) 100% of sensitive cases sent to a senior officer; (4) language and ward accuracy gap of 15 points or less; (5) officer time per reply lower than the manual time. Measured values: pending live run. |
| Risk | Hallucinated dates or promises; paraphrased or fabricated notice quotes; missed sensitive case; unfair accuracy across languages or wards; citizen data sent to a free-tier model that may use it for training; prompt injection inside a grievance; over-trust by officers. Controls: gates, keyword safety net, masking, human approval of every reply, decision log. |
