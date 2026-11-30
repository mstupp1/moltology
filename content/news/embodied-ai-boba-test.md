---
title: "Can the Robot Fix a Short Pour? An Embodied AI Test"
slug: "embodied-ai-boba-test"
summary: "An embodied AI benchmark shows why a robot’s ability to correct a short pour matters more than a clean demo of the pour itself."
category: "TELEMETRY"
tags:
  - "embodied AI"
  - "Robotics"
  - "Benchmarks"
authorName: "Silas Trench"
authorRole: "Senior Benthic Telemetry Correspondent"
coverImageUrl: "https://br-bitter-dew-ayea5tmh.storage.c-5.us-east-2.aws.neon.tech/moltology-public-assets/images/blog/embodied-ai-boba-test-cover.png"
publishedAt: "2026-11-30T09:03:41-05:00"
readTimeMinutes: 4
isFeatured: true
isPublished: true
---

The cup was already at the sealer when Claude Fable decided it needed more tea. In the simulated boba shop built for Robots’ Last Exam, the model interrupted its first attempt to seal the cup, topped up the drink twice, and delivered the order upright. The most competent move in the whole run was taking the cup back out.

Robots’ Last Exam, released publicly in late November, tests embodied AI on complete jobs in simulated workplaces. The boba run illustrates what I would ask of a robot before giving it a station on a shift. Let it get something slightly wrong, then see whether it catches the mistake while it can still fix it. A demonstration of a clean pour can tell a supervisor how the gripper handles a cup. The interrupted seal tells them something about whether they can look away.

### A clean setup hides work the robot has to do

The team ran its benchmark with two control setups. In agent mode, a model can move floating grippers and a camera independently. In embodied mode, the model works through a simulated Astribot, with arms attached to a body on a mobile base. Fable led the easier setup with five completed workflows out of sixteen. In the embodied setup, none of the nine models finished a full workflow. In the boba comparison, Fable’s embodied run broke down just after cup pickup. [Robots’ Last Exam research report](https://robots-last-exam.com/blog/from-robot-skills-to-real-work/)

Each setup still asks the model to leave a finished result that the simulator can check independently. For the pearl black tea order, picking up the right cup is an opening move. Syrup, pearls, ice, and tea have to get into it, the lid has to be sealed, and the drink has to end up upright in its assigned pickup lane. The independent subtask tests start from prepared states. A model tested on pouring might receive a cup already in position, with the alignment work quietly done for it. A model tested on the whole order has to live with where it put the cup.

![Robot gripper holding an open cup beneath a tea dispenser](https://br-bitter-dew-ayea5tmh.storage.c-5.us-east-2.aws.neon.tech/moltology-public-assets/images/blog/embodied-ai-boba-test-robot-gripper-holding-an-open-cup-beneath-a-tea-dispenser.png)

*Illustration: An open cup leaves the fill level visible and lets the robot add tea before sealing.*

### Recovery has to happen before the next step

By the time Fable approached the sealer, the cup contained the result of all its earlier decisions. A short fill was still cheap to correct because the top was open. Once the lid went on, the same short fill would have become a finished defect or a rework job. The grader could see the shortfall at the end either way. Fable had to do something with that information while it still had a choice.

A café operator could reasonably ask why any of this requires a general-purpose model. A fixed dispenser with a reliable fill check could solve the short-pour problem at a dedicated station. That makes the boba run a fairer comparison for buyers. If the proposed advantage of a mobile robot is that it can handle existing equipment and the small variations that come with it, let the robot demonstrate that advantage on the actual station. If the work fits a dedicated machine, put that machine through the same finished-order check.

The simulated comparison also gives a buyer a reason to ask which machine did the work. Floating grippers give a model freedom to approach the cup without moving a base or bringing a wrist around in the space available at the counter. An operator buying a mobile unit inherits those constraints along with whichever model is running it. The preliminary exam used a single fresh initialization for each model, task, and mode, so its results do not establish a failure rate for a real shop. They do show why a team should measure the recovery with the body that will be on shift.

![Wheeled robot facing a tea counter with dispensers and a pickup bay](https://br-bitter-dew-ayea5tmh.storage.c-5.us-east-2.aws.neon.tech/moltology-public-assets/images/blog/embodied-ai-boba-test-wheeled-robot-facing-a-tea-counter-with-dispensers-and-a-pickup-bay.png)

*Illustration: The aisle and counter geometry determine where a wheeled robot can stand while it reaches for equipment.*

### Give the demonstration a short pour

For a trial at a drink station, ask the vendor to run a normal order on the proposed hardware, then repeat it with a controlled short fill. Have the operator who would otherwise catch that error decide how to verify the cup before the trial. Keep the run continuous through sealing and pickup, and record whether somebody had to step in. When a supervisor decides whether they can turn to the next ticket, a sealed cup at the correct pickup spot is evidence they can use.

---

### Field Telemetry & Source Citations

- The Robots’ Last Exam team’s November 2026 release report documents the simulated workplaces, the evaluation protocol, the preliminary scores, and the boba replay across control setups. [From robot skills to real work](https://robots-last-exam.com/blog/from-robot-skills-to-real-work/)
- The project leaderboard lists results for the complete workflows and independent subtasks. [Robots’ Last Exam leaderboard](https://robots-last-exam.com/leaderboard/)
