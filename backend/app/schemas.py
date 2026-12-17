from datetime import datetime

from pydantic import BaseModel, ConfigDict, EmailStr, Field, model_validator


class RegisterRequest(BaseModel):
    full_name: str = Field(min_length=2, max_length=120)
    email: EmailStr
    password: str = Field(min_length=12, max_length=128)


class LoginRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=128)


class UserResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    full_name: str
    email: EmailStr
    created_at: datetime


class AuthResponse(BaseModel):
    user: UserResponse


class EmailRequest(BaseModel):
    email: EmailStr


class TokenRequest(BaseModel):
    token: str = Field(min_length=20, max_length=256)


class PasswordResetRequest(TokenRequest):
    password: str = Field(min_length=12, max_length=128)


class DeleteAccountRequest(BaseModel):
    password: str = Field(min_length=1, max_length=128)


class ExerciseRecordCreate(BaseModel):
    exercise_name: str = Field(min_length=2, max_length=80)
    reps: int | None = Field(default=None, ge=0, le=10000)
    duration_seconds: int | None = Field(default=None, ge=0, le=86400)

    @model_validator(mode="after")
    def require_a_measurement(self):
        if not ((self.reps or 0) > 0 or (self.duration_seconds or 0) > 0):
            raise ValueError("Provide positive repetitions or duration seconds.")
        return self


class ExerciseRecordResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    exercise_name: str
    reps: int
    duration_seconds: int | None
    recorded_at: datetime


class WorkoutSessionResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    started_at: datetime
    ended_at: datetime | None
    duration_seconds: int | None
    status: str


class WorkoutSessionDetail(WorkoutSessionResponse):
    exercises: list[ExerciseRecordResponse]


class WorkoutSessionSummary(WorkoutSessionResponse):
    exercises: list[ExerciseRecordResponse] = Field(default_factory=list)
