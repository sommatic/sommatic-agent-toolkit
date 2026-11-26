# Workflows

> A workflow is a versioned graph of nodes that Sommatic runs step by step when a trigger fires. Design it in the studio or in Git, test the draft, publish a version and follow every run.

Source: https://docs.sommatic.ai/en/workflows/ (updated 2026-11-26)

A workflow turns an event into work: an email arrives, a webhook is called or a schedule ticks, and Sommatic runs a
graph of nodes that classify, transform, call systems and, when the case needs a person, open a task. Every run is
recorded node by node, so you can always answer what happened, with which data and why.

Diagram: Each node returns an envelope; its port chooses the next edge of the graph, and every step is recorded.

