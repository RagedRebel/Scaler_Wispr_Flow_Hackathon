from datetime import datetime, time, timedelta

from app.config import DEMO_ID
from app.db.session import Session
from app.models.entities import Checkin, User
from app.models.schemas import Intake
from app.services.fusion_service import INDIA, today
from app.services.llm_service import summary
from app.services.records import create_record, recalculate
from app.services.wispr_service import DEFAULT_DICTIONARY
from sqlalchemy import delete


def populate(db, user):
    levels = [0, 0, 0, 0.05, 0.14, 0.22, 0.29, 0.35, 0.41, 0.62, 0.88, 0.70, 0.42, 0.34]
    for i, level in enumerate(levels):
        day = today() - timedelta(days=13 - i)
        shift = (i % 3 - 1) * 0.009
        features = {
            "f0": 174 * (1 + level * 0.19 + shift),
            "jitter": 0.24 + level * 1.3 + shift,
            "shimmer": 1.2 + level * 4 + shift,
            "hnr": 24 - level * 15 + shift,
            "mfcc": [level] * 13,
            "longest_voiced": 4.8 - level * 2,
            "snr": 25 - level * 5,
        }
        duration = max(0, i - 4)
        data = {
            "symptoms": ["dry cough"] if duration else [],
            "onset_date": day - timedelta(days=duration) if duration else day,
            "duration_days": duration,
            "severity": round(level * 9),
            "medications": ["Asthalin"] if i in (9, 10, 11) else [],
            "red_flags": [],
            "confidence": 0.95,
        }
        record = Intake(**data, ui_summary=summary(data, user.ui_language))
        create_record(
            db,
            user,
            record,
            features,
            i < 3,
            created_at=datetime.combine(day, time(8, 30), INDIA),
        )
    recalculate(db, user)


def seed():
    with Session.begin() as db:
        user = db.get(User, DEMO_ID)
        if not user:
            user = User(
                id=DEMO_ID,
                name="Demo",
                custom_dictionary_json=DEFAULT_DICTIONARY,
                is_demo=True,
            )
            db.add(user)
            db.flush()
        else:
            db.execute(delete(Checkin).where(Checkin.user_id == user.id))
        populate(db, user)


if __name__ == "__main__":
    seed()
