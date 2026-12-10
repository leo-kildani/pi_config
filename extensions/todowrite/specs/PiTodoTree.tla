---------------------------- MODULE PiTodoTree ----------------------------
(****************************************************************************)
(* Bounded model of extensions/todowrite under session lifecycle events.     *)
(*                                                                          *)
(* Modelled:                                                                *)
(*   - the in-memory `todos` cache, derived from tool-result details        *)
(*   - one persisted write-todos result per tree node ("entries")           *)
(*   - `/tree` navigation between an ancestor, a descendant, and an empty   *)
(*     sibling branch, with the reconstructState() rebuild                  *)
(*   - the run-scoped drift budget (agent_start reset, turn_end decrement)  *)
(*   - nondeterministic shutdown, abort, and tool outcomes                  *)
(*                                                                          *)
(* Abstracted, and covered elsewhere:                                       *)
(*   - resolveTodos(): a successful patch may target any list. This is an   *)
(*     over-approximation, so any violation TLC finds is reachable. The     *)
(*     resolver's own legality is proven by resolve.test.ts.                *)
(*   - content text and list order: inert for every invariant here.         *)
(*   - a rejected call is atomic and changes nothing, so it is not a step.  *)
(*                                                                          *)
(* Tree (fixed, 4 nodes):                                                   *)
(*        n1                                                                 *)
(*       /  \\                                                               *)
(*      n2   n4   <- n4 is the empty sibling branch                          *)
(*      |                                                                    *)
(*      n3                                                                   *)
(****************************************************************************)

EXTENDS Naturals, Sequences, TLC

CONSTANTS Ids, Statuses, MaxNudges

NONE == "none"
Outcomes == {"completed", "aborted", "error"}
Nodes == {"n1", "n2", "n3", "n4"}

Path == [n1 |-> <<"n1">>,
         n2 |-> <<"n1", "n2">>,
         n3 |-> <<"n1", "n2", "n3">>,
         n4 |-> <<"n1", "n4">>]

Lists == [Ids -> Statuses \cup {NONE}]
EmptyList == [i \in Ids |-> NONE]

(* A node either holds a persisted result or holds nothing. "Nothing" and "a
   cleared list" reconstruct alike, but the flag keeps the types uniform. *)
Entry == [present : BOOLEAN, list : Lists]
Absent == [present |-> FALSE, list |-> EmptyList]

VARIABLES active, entries, cache, touched, nudgesLeft, runOpen, closed, outcome, lastContinue, pendingWrite

vars == <<active, entries, cache, touched, nudgesLeft, runOpen, closed, outcome, lastContinue, pendingWrite>>

TypeOK ==
  /\ active \in Nodes
  /\ entries \in [Nodes -> Entry]
  /\ cache \in Lists
  /\ touched \in BOOLEAN
  /\ nudgesLeft \in 0..MaxNudges
  /\ runOpen \in BOOLEAN
  /\ closed \in BOOLEAN
  /\ outcome \in Outcomes
  /\ lastContinue \in BOOLEAN
  /\ pendingWrite \in BOOLEAN

HasOpenWork(list) == \E i \in Ids : list[i] = "pending"

(****************************************************************************)
(* reconstructState(): the last write-todos result along the active branch, *)
(* else the empty list. Mirrors the entry scan in index.ts.                 *)
(****************************************************************************)
RECURSIVE FoldPath(_, _)
FoldPath(path, acc) ==
  IF path = <<>> THEN acc
  ELSE LET e == entries[Head(path)]
       IN FoldPath(Tail(path), IF e.present THEN e.list ELSE acc)

Reconstruct(n) == FoldPath(Path[n], EmptyList)

Init ==
  /\ active = "n1"
  /\ entries = [n \in Nodes |-> Absent]
  /\ cache = EmptyList
  /\ touched = FALSE
  /\ nudgesLeft = MaxNudges
  /\ runOpen = FALSE
  /\ closed = FALSE
  /\ outcome = "completed"
  /\ lastContinue = FALSE
  /\ pendingWrite = FALSE

(* agent_start: a run begins with a fresh budget. *)
StartRun ==
  /\ ~runOpen /\ ~closed
  /\ runOpen' = TRUE
  /\ touched' = FALSE
  /\ nudgesLeft' = MaxNudges
  /\ lastContinue' = FALSE
  /\ pendingWrite' = FALSE
  /\ UNCHANGED <<active, entries, cache, closed, outcome>>

(* write-todos.execute: patch the cache, then the result is persisted or lost. *)
WriteMutate ==
  /\ runOpen /\ ~closed /\ ~pendingWrite
  /\ \E newList \in Lists :
       /\ cache' = newList
       /\ touched' = TRUE
       /\ pendingWrite' = TRUE
       /\ UNCHANGED <<active, entries, nudgesLeft, runOpen, closed, outcome, lastContinue>>

(* The tool-result message lands on the active node. *)
PersistWrite ==
  /\ runOpen /\ ~closed /\ pendingWrite
  /\ entries' = [entries EXCEPT ![active] = [present |-> TRUE, list |-> cache]]
  /\ pendingWrite' = FALSE
  /\ UNCHANGED <<active, cache, touched, nudgesLeft, runOpen, closed, outcome, lastContinue>>

(* tool_execution_end: status line and widget. *)
RefreshUI ==
  /\ runOpen /\ ~closed
  /\ UNCHANGED vars

(* turn_end: at most MaxNudges continues per run, only on a completed text turn. *)
TurnEnd ==
  /\ runOpen /\ ~closed
  /\ \E o \in Outcomes :
       LET nudge == o = "completed" /\ touched /\ nudgesLeft > 0 /\ HasOpenWork(cache)
       IN /\ outcome' = o
          /\ nudgesLeft' = IF nudge THEN nudgesLeft - 1 ELSE nudgesLeft
          /\ lastContinue' = nudge
          /\ UNCHANGED <<active, entries, cache, touched, runOpen, closed, pendingWrite>>

(* The run ends. agent_settled rebuilds the cache, so the branch wins. *)
EndRun ==
  /\ runOpen /\ ~closed /\ ~pendingWrite
  /\ runOpen' = FALSE
  /\ cache' = Reconstruct(active)
  /\ lastContinue' = FALSE
  /\ UNCHANGED <<active, entries, touched, nudgesLeft, closed, outcome, pendingWrite>>

(* An aborted run settles too. The rebuild is what repairs a write whose tool
   result was discarded; without it the cache stays ahead of the branch. *)
AbortRun ==
  /\ runOpen /\ ~closed
  /\ runOpen' = FALSE
  /\ cache' = Reconstruct(active)
  /\ lastContinue' = FALSE
  /\ pendingWrite' = FALSE
  /\ UNCHANGED <<active, entries, touched, nudgesLeft, closed, outcome>>

(* session_tree / session_start: rebuild from the new branch, keeping the
   run-scoped drift state as the implementation does. *)
Navigate ==
  /\ ~runOpen /\ ~closed /\ ~pendingWrite
  /\ \E n \in Nodes :
       /\ active' = n
       /\ cache' = Reconstruct(n)
       /\ UNCHANGED <<entries, touched, nudgesLeft, runOpen, closed, outcome, lastContinue, pendingWrite>>

(* session_shutdown: teardown at any point of the idle lifecycle. *)
Shutdown ==
  /\ ~closed
  /\ closed' = TRUE
  /\ runOpen' = FALSE
  /\ lastContinue' = FALSE
  /\ pendingWrite' = FALSE
  /\ UNCHANGED <<active, entries, cache, touched, nudgesLeft, outcome>>

Next ==
  \/ StartRun
  \/ WriteMutate
  \/ PersistWrite
  \/ RefreshUI
  \/ TurnEnd
  \/ EndRun
  \/ AbortRun
  \/ Navigate
  \/ Shutdown

Spec == Init /\ [][Next]_vars

(****************************************************************************)
(* Safety properties                                                         *)
(****************************************************************************)
(* A live session's cache must match its branch. Shutdown ends observation:
   the instance is torn down and a new session starts from the branch anyway. *)
CacheMatchesBranch == (~runOpen /\ ~closed) => cache = Reconstruct(active)

(* Teardown leaves nothing running and nothing queued. *)
ShutdownStopsRun == closed => (~runOpen /\ ~lastContinue /\ ~pendingWrite)

NoContinueOnShutdown == lastContinue => (~closed /\ runOpen /\ outcome = "completed")

BoundedNudges ==
  /\ nudgesLeft \in 0..MaxNudges
  /\ lastContinue => nudgesLeft < MaxNudges

(* A nudge only follows a turn that changed the list. Open work is an enabling
   condition on TurnEnd; the cache can change afterwards in the same run, so it
   is not an invariant over later states. *)
ContinueOnlyTouched == lastContinue => touched

NudgeResetsOnRun == lastContinue => runOpen

====
