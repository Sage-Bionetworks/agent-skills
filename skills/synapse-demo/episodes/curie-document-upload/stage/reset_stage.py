#!/usr/bin/env python3
"""
Reset the Curator chatbot demo stage so it can be re-recorded from an empty grid.

Curator reopens the latest grid session for a task's source (its file view), and grid
sessions belong to the user who opened them, so an API token for another account (e.g. a
service account) cannot clear them. Instead, each reset gives the task a *new* file view,
which makes Curator start a fresh grid:

  1. Clear template-field annotations (fields of the stage's schema, plus `Component`) from
     every file in the upload folder. Non-template annotations (e.g. `accessType`) are kept.
  2. Delete the folder's existing curation task(s) and their file views, then bind the schema
     and create a new file view + task with synapseclient's `create_file_based_metadata_task`.
     The old view must be deleted first: storing an entity whose name already exists in the
     parent updates it in place and keeps its ID (and therefore its grid session).

Settings come from stage.json next to this script, overlaid by stage.local.json (gitignored)
if present, so you can point the episode at your own sandbox without editing tracked files.
Writes .stage/current_task.json (task id/name, project) for the recording flow.
Dry run by default; pass --apply to write changes.

Usage (-I keeps stray .py files in the working directory from shadowing stdlib modules):
  python -I episodes/curie-document-upload/stage/reset_stage.py            # dry run
  python -I episodes/curie-document-upload/stage/reset_stage.py --apply
  python -I episodes/curie-document-upload/stage/reset_stage.py --apply --annotations-only

Auth: SYNAPSE_AUTH_TOKEN, else the login in ~/.synapseConfig. Requires synapseclient>=4.13.
"""
import argparse
import json
import os
import sys
from pathlib import Path

import synapseclient

HERE = Path(__file__).resolve().parent          # episodes/<episode>/stage
SKILL_DIR = HERE.parents[2]                     # skills/synapse-demo
EXTRA_FIELDS = {"Component"}


def load_stage(path: Path) -> dict:
    stage = json.loads(path.read_text())
    local = path.with_name("stage.local.json")
    if local.exists():
        stage.update(json.loads(local.read_text()))
        print(f"Using overrides from {local.name}")
    missing = [k for k in ("folder_id", "schema_uri", "instructions") if not stage.get(k)]
    if missing:
        sys.exit(f"Missing stage setting(s) {missing}: set them in stage.local.json (see EPISODE.md)")
    return stage


def template_fields(syn, schema_uri: str) -> set[str]:
    schema = syn.restGET(f"/schema/type/registered/{schema_uri}")
    print(f"Schema {schema_uri}: {len(schema.get('properties', {}))} fields")
    return set(schema.get("properties", {})) | EXTRA_FIELDS


def clear_annotations(syn, folder_id: str, fields: set[str], apply: bool) -> None:
    changed = 0
    for child in syn.getChildren(folder_id, includeTypes=["file"]):
        annos = syn.get_annotations(child["id"])
        to_clear = sorted(k for k in annos if k in fields)
        if not to_clear:
            print(f"  {child['name']}: clean")
            continue
        changed += 1
        print(f"  {child['name']}: clear {to_clear}")
        if apply:
            for k in to_clear:
                del annos[k]
            syn.set_annotations(annos)
    print(f"{'Cleared' if apply else 'Would clear'} template annotations on {changed} file(s).")


def tasks_for_folder(syn, project_id: str, folder_id: str):
    from synapseclient.models.curation import CurationTask

    return [
        t for t in CurationTask.list(project_id=project_id, synapse_client=syn)
        if getattr(t.task_properties, "upload_folder_id", None) == folder_id
    ]


def is_view_of_folder(syn, view_id: str, folder_id: str) -> bool:
    """Only delete entity views scoped to exactly this folder."""
    view = syn.restGET(f"/entity/{view_id}")
    return (
        view.get("concreteType", "").endswith(".EntityView")
        and view.get("scopeIds") in ([folder_id.removeprefix("syn")], [folder_id])
    )


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--apply", action="store_true", help="Write changes (default: dry run)")
    ap.add_argument("--annotations-only", action="store_true", help="Only clear annotations; keep the task")
    ap.add_argument("--stage", default=str(HERE / "stage.json"))
    args = ap.parse_args()

    stage = load_stage(Path(args.stage))
    folder_id = stage["folder_id"]
    syn = synapseclient.Synapse(silent=True)
    token = os.environ.get("SYNAPSE_AUTH_TOKEN")
    if token:
        syn.login(authToken=token, silent=True)
    else:
        syn.login(silent=True)

    from synapseclient.extensions.curator.utils import project_id_from_entity_id

    project_id = project_id_from_entity_id(folder_id, synapse_client=syn)
    folder_name = syn.restGET(f"/entity/{folder_id}")["name"]
    task_name = stage.get("task_name") or f"{folder_name} ({folder_id})"
    view_name = stage.get("view_name") or f"{task_name} file view"
    print(f"Account {syn.getUserProfile()['userName']}; project {project_id}; folder '{folder_name}' ({folder_id})")

    print("\n1. Annotations")
    clear_annotations(syn, folder_id, template_fields(syn, stage["schema_uri"]), args.apply)
    if args.annotations_only:
        return 0

    old = tasks_for_folder(syn, project_id, folder_id)
    old_views = [t.task_properties.file_view_id for t in old if getattr(t.task_properties, "file_view_id", None)]
    print(f"\n2. Task '{task_name}': replace {[t.task_id for t in old] or 'none'} (file views {old_views or 'none'})")
    if not args.apply:
        print("Dry run: would delete the old task(s) and view(s), then create a new view + task.")
        print("Re-run with --apply to write changes.")
        return 0

    for task in old:
        task.delete(synapse_client=syn)
        print(f"  Deleted task {task.task_id}")
    for view_id in old_views:
        if is_view_of_folder(syn, view_id, folder_id):
            syn.delete(view_id)
            print(f"  Deleted file view {view_id}")
        else:
            print(f"  Kept {view_id} (not a view scoped to {folder_id})")

    from synapseclient.extensions.curator import create_file_based_metadata_task

    view_id, task_id = create_file_based_metadata_task(
        folder_id=folder_id,
        curation_task_name=task_name,
        instructions=stage["instructions"],
        entity_view_name=view_name,
        schema_uri=stage["schema_uri"],
        assignee_principal_id=stage.get("assignee_principal_id"),
        synapse_client=syn,
    )
    print(f"  New task {task_id} with file view {view_id}")
    if view_id in old_views:
        sys.exit("File view ID unchanged; Curator would reopen the previous grid session.")

    state = {"task_id": task_id, "task_name": task_name, "fileview_id": view_id, "project_id": project_id}
    (SKILL_DIR / ".stage").mkdir(exist_ok=True)
    (SKILL_DIR / ".stage" / "current_task.json").write_text(json.dumps(state, indent=2))
    print(f"\nStage ready: task {task_id} in {project_id}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
