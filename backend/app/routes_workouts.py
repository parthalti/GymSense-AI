from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.database import get_db
from app.dependencies import get_current_user
from app.models import ExerciseRecord, User, WorkoutSession
from app.schemas import (
    ExerciseRecordCreate,
    WorkoutSessionDetail,
    WorkoutSessionResponse,
    WorkoutSessionSummary,
)

router = APIRouter(prefix="/api/sessions", tags=["workout history"])


def get_owned_session(session_id: int, user_id: int, db: Session) -> WorkoutSession:
    workout = db.scalar(
        select(WorkoutSession)
        .options(selectinload(WorkoutSession.exercises))
        .where(WorkoutSession.id == session_id, WorkoutSession.user_id == user_id)
    )
    if workout is None:
        # Do not reveal whether another member owns this session.
        raise HTTPException(status_code=404, detail="Workout session not found.")
    return workout


@router.post("", response_model=WorkoutSessionResponse, status_code=status.HTTP_201_CREATED)
def start_session(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    workout = WorkoutSession(user_id=current_user.id, status="active")
    db.add(workout)
    db.commit()
    db.refresh(workout)
    return workout


@router.get("", response_model=list[WorkoutSessionSummary])
def list_my_sessions(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return db.scalars(
        select(WorkoutSession)
        .options(selectinload(WorkoutSession.exercises))
        .where(WorkoutSession.user_id == current_user.id)
        .order_by(WorkoutSession.started_at.desc())
    ).all()


@router.get("/{session_id}", response_model=WorkoutSessionDetail)
def get_my_session(
    session_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return get_owned_session(session_id, current_user.id, db)


@router.post("/{session_id}/exercises", response_model=WorkoutSessionDetail)
def add_exercise_record(
    session_id: int,
    payload: ExerciseRecordCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    workout = get_owned_session(session_id, current_user.id, db)
    if workout.status != "active":
        raise HTTPException(status_code=409, detail="Cannot add exercises to a finished session.")

    record = ExerciseRecord(
        session_id=workout.id,
        exercise_name=payload.exercise_name.strip(),
        reps=payload.reps,
    )
    if len(record.exercise_name) < 2:
        raise HTTPException(status_code=422, detail="Exercise name is required.")

    db.add(record)
    db.commit()
    return get_owned_session(session_id, current_user.id, db)


@router.post("/{session_id}/finish", response_model=WorkoutSessionDetail)
def finish_session(
    session_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    workout = get_owned_session(session_id, current_user.id, db)
    if workout.status == "finished":
        return workout

    ended_at = datetime.now(timezone.utc)
    started_at = workout.started_at
    if started_at.tzinfo is None:
        started_at = started_at.replace(tzinfo=timezone.utc)

    workout.ended_at = ended_at
    workout.duration_seconds = max(0, int((ended_at - started_at).total_seconds()))
    workout.status = "finished"
    db.commit()
    return get_owned_session(session_id, current_user.id, db)
