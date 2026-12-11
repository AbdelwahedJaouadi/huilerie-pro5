from datetime import datetime
from decimal import Decimal
from typing import Literal, Optional

from pydantic import BaseModel, Field, model_validator

from lib.weighing import derive_net_weight_kg, validate_weight_kg

Role = Literal["admin", "worker"]
Grade = Literal["extra_vierge", "vierge", "lampante"]


class User(BaseModel):
    id: str
    username: str
    full_name: str
    role: Role
    active: bool
    created_at: datetime


class LoginIn(BaseModel):
    username: str = Field(min_length=1)
    password: str = Field(min_length=1)


class UserCreate(BaseModel):
    username: str = Field(min_length=2, max_length=40)
    full_name: str = Field(min_length=1, max_length=80)
    password: str = Field(min_length=4, max_length=100)
    role: Role = "worker"


class UserUpdate(BaseModel):
    username: Optional[str] = Field(default=None, min_length=2, max_length=40)
    full_name: Optional[str] = Field(default=None, min_length=1, max_length=80)
    role: Optional[Role] = None
    active: Optional[bool] = None
    password: Optional[str] = Field(default=None, min_length=4, max_length=100)


class LabAnalysis(BaseModel):
    id: str
    load_id: str
    code: str
    client_name: str
    acidity: float
    peroxide: Optional[float] = None
    k232: Optional[float] = None
    k270: Optional[float] = None
    oil_content_pct: Optional[float] = None
    classification: Grade
    oil_type: Optional[str] = None
    specification_reference: Optional[str] = None
    notes: str = ""
    created_at: datetime
    created_by: str


class LabCreate(BaseModel):
    code: str = Field(min_length=1)
    acidity: float = Field(ge=0, le=100)
    peroxide: Optional[float] = Field(default=None, ge=0)
    k232: Optional[float] = Field(default=None, ge=0)
    k270: Optional[float] = Field(default=None, ge=0)
    oil_content_pct: Optional[float] = Field(default=None, ge=0, le=100)
    classification: Optional[Grade] = None
    oil_type: Optional[str] = Field(default=None, max_length=60)
    specification_reference: Optional[str] = Field(default=None, max_length=160)
    notes: str = ""


class Load(BaseModel):
    id: str
    code: str
    client_name: str
    phone: str
    olive_kg: float
    available_olive_kg: float
    gross_weight_kg: Optional[float] = None
    tare_weight_kg: Optional[float] = None
    weight_source: Optional[Literal["manual", "scale"]] = None
    weighed_at: Optional[datetime] = None
    weighed_by: Optional[str] = None
    ownership_transferred: bool = False
    ownership_transferred_at: Optional[datetime] = None
    oil_kg: Optional[float] = None
    oil_liters: Optional[float] = None
    yield_pct: Optional[float] = None
    status: Literal["pending", "pressing", "done", "delivered", "cancelled"]
    day: str
    season: str = ""
    created_at: datetime
    created_by: str
    created_by_name: Optional[str] = None
    bags: Optional[int] = None
    variety: Optional[str] = None
    notes: Optional[str] = None
    oil_ready_at: Optional[datetime] = None
    delivered_at: Optional[datetime] = None
    delivered_by: Optional[str] = None
    reminder_sent_at: Optional[datetime] = None
    cancel_reason: Optional[str] = None
    cancelled_at: Optional[datetime] = None
    cancelled_by: Optional[str] = None
    # admin-only fields — None for workers
    price_per_kg: Optional[float] = None
    amount: Optional[float] = None
    lab: Optional[LabAnalysis] = None


class LoadCreate(BaseModel):
    idempotency_key: Optional[str] = Field(default=None, min_length=16, max_length=128)
    client_name: str = Field(min_length=1, max_length=100)
    phone: str = Field(min_length=4, max_length=30)
    olive_kg: Optional[float] = Field(default=None, gt=0, le=1_000_000)
    gross_weight_kg: Optional[Decimal] = Field(default=None, gt=0, le=1_000_000, max_digits=12)
    tare_weight_kg: Optional[Decimal] = Field(default=None, gt=0, le=1_000_000, max_digits=12)
    bags: Optional[int] = Field(default=None, ge=0, le=100_000)
    variety: Optional[str] = Field(default=None, max_length=60)
    notes: Optional[str] = Field(default=None, max_length=500)
    initial_status: Literal["pending", "pressing"] = "pending"

    @model_validator(mode="before")
    @classmethod
    def validate_raw_weight_evidence(cls, values):
        if not isinstance(values, dict):
            return values
        gross = values.get("gross_weight_kg")
        tare = values.get("tare_weight_kg")
        if (gross is None) != (tare is None):
            raise ValueError("gross_and_tare_must_be_provided_together")
        if gross is not None and tare is not None:
            # Validate the original JSON values before Pydantic can coerce bools
            # or other input types into floats and hide their original form.
            derive_net_weight_kg(gross, tare)
        elif values.get("olive_kg") is not None:
            # Legacy net-only requests remain supported, but booleans and
            # readings finer than 0.001 kg are never valid weight evidence.
            validate_weight_kg(values["olive_kg"], "olive_weight")
        return values

    @model_validator(mode="after")
    def validate_weight_evidence(self):
        has_gross = self.gross_weight_kg is not None
        has_tare = self.tare_weight_kg is not None

        if has_gross != has_tare:
            raise ValueError("gross_and_tare_must_be_provided_together")

        if has_gross and has_tare:
            try:
                net_kg = derive_net_weight_kg(
                    self.gross_weight_kg,
                    self.tare_weight_kg,
                )
            except ValueError as exc:
                raise ValueError(str(exc)) from None
            # The API never trusts a client-supplied net when scale readings exist.
            self.olive_kg = float(net_kg)
        elif self.olive_kg is None:
            raise ValueError("olive_kg_or_gross_and_tare_required")

        return self


class StatusUpdate(BaseModel):
    status: Literal["pending", "pressing", "done", "delivered"]


class SeasonInfo(BaseModel):
    current: str
    active: str
    auto: bool
    available: list[str]


class SeasonSet(BaseModel):
    season: str = Field(default="", pattern=r"^(\d{4}-\d{4})?$")  # "" = automatic (by date)


class Varieties(BaseModel):
    varieties: list[str] = Field(max_length=100)


class ClientCreate(BaseModel):
    client_name: str = Field(min_length=2, max_length=100)
    phone: str = Field(min_length=4, max_length=30)


class CancelBody(BaseModel):
    reason: str = Field(min_length=3, max_length=300)


class OilUpdate(BaseModel):
    oil_kg: float = Field(ge=0)
    oil_liters: float = Field(ge=0)


class DailyPoint(BaseModel):
    day: str
    olive_kg: float
    oil_kg: float
    revenue: Optional[float] = None


class Stats(BaseModel):
    today: str
    season: str = ""
    loads_today: int
    non_terminated: int = 0
    loads_total: int
    pending: int
    olive_kg_today: float
    oil_kg_today: float
    oil_liters_today: Optional[float] = None
    olive_kg_total: float
    oil_kg_total: float
    avg_yield: Optional[float] = None
    revenue_today: Optional[float] = None
    revenue_total: Optional[float] = None
    daily: list[DailyPoint]


class MillInfo(BaseModel):
    mill_name: str = ""
    mill_address: str = ""
    mill_phone: str = ""
    mill_logo: str = Field(default="", max_length=700_000)  # data URL (image resized client-side)


DEFAULT_SMS_ARRIVAL = (
    "{mill}: Bonjour {name}, votre code: {code} - Olives: {olive_kg} kg.\n"
    "{mill}: مرحبا {name}، الكود متاعك: {code} - الزيتون: {olive_kg} كغ."
)
DEFAULT_SMS_READY = (
    "{mill}: {name}, votre huile est prête: {oil_kg} Li (code {code}).\n"
    "{mill}: {name}، الزيت متاعك جاهز: {oil_kg} لتر (الكود {code})."
)
DEFAULT_SMS_REMINDER = (
    "{mill}: {name}, rappel: votre huile ({oil_kg} Li, code {code}) vous attend.\n"
    "{mill}: {name}، تذكير: الزيت متاعك ({oil_kg} لتر، الكود {code}) في انتظارك."
)


class TwilioConfigOut(BaseModel):
    account_sid: str = ""
    from_number: str = ""
    messaging_service_sid: str = ""
    has_token: bool = False
    source: Literal["db", "env", "none"] = "none"
    mode: Literal["simulated", "live"] = "simulated"


class TwilioConfigIn(BaseModel):
    account_sid: str = Field(min_length=10, max_length=64)
    auth_token: str = Field(default="", max_length=128)  # empty = keep stored token
    from_number: str = Field(default="", max_length=30)
    messaging_service_sid: str = Field(default="", max_length=64)


class SmsTestIn(BaseModel):
    phone: str = Field(min_length=4, max_length=30)


class SmsTestResult(BaseModel):
    status: Literal["simulated", "sent", "failed", "disabled"]
    error: Optional[str] = None
    to_number: str
    mode: Literal["simulated", "live"]


class ReminderRunResult(BaseModel):
    sent: int


class PumpConfig(BaseModel):
    id: str = Field(min_length=1, max_length=80)
    name: str = Field(min_length=1, max_length=60)
    active: bool = True


class ScaleConfig(BaseModel):
    enabled: bool = False
    manufacturer: str = Field(default="", max_length=100)
    model: str = Field(default="", max_length=100)
    connection_type: Literal["serial", "ethernet", "usb"] = "serial"
    serial_port: str = Field(default="", max_length=120)
    baud_rate: int = Field(default=9600, ge=300, le=921600)
    data_bits: Literal[7, 8] = 8
    parity: Literal["none", "even", "odd"] = "none"
    stop_bits: Literal[1, 2] = 1
    host: str = Field(default="", max_length=255)
    port: Optional[int] = Field(default=None, ge=1, le=65535)
    protocol: str = Field(default="", max_length=120)
    unit: Literal["kg", "g", "lb"] = "kg"
    decimal_places: int = Field(default=3, ge=0, le=3)
    stable_readings: int = Field(default=3, ge=1, le=20)
    device_id: str = Field(default="", max_length=120)

    @model_validator(mode="after")
    def validate_connection_fields(self):
        if self.enabled and self.connection_type == "serial" and not self.serial_port.strip():
            raise ValueError("scale_serial_port_required")
        if self.enabled and self.connection_type == "ethernet":
            if not self.host.strip() or self.port is None:
                raise ValueError("scale_ethernet_host_and_port_required")
        if self.enabled and not self.protocol.strip():
            raise ValueError("scale_protocol_required")
        return self


class AppSettings(MillInfo):
    scale_config: ScaleConfig = Field(default_factory=ScaleConfig)
    pump_system_enabled: bool = False
    pumps: list[PumpConfig] = Field(default_factory=list, max_length=100)
    price_per_kg: float = Field(ge=0)
    tva_enabled: bool = False
    tva_rate: float = Field(default=0, ge=0, le=100)
    numeric_format_sample: str = Field(default="1 234,567", pattern=r"^\d{1,3}(?: \d{3})*,\d{3}$", max_length=32)
    login_image: str = Field(default="", max_length=700_000)
    tv_image: str = Field(default="", max_length=700_000)
    tv_youtube_url: str = Field(default="", max_length=2000)
    tv_video_source: Literal["youtube", "direct"] = "youtube"
    tv_display_mode: Literal["background", "split", "fullscreen"] = "background"
    tv_video_enabled: bool = True
    tv_receipt_duration: int = Field(default=8, ge=3, le=30)
    sms_enabled: bool = True
    sms_arrival_template: str = Field(default=DEFAULT_SMS_ARRIVAL, max_length=600)
    sms_ready_template: str = Field(default=DEFAULT_SMS_READY, max_length=600)
    sms_reminder_template: str = Field(default=DEFAULT_SMS_REMINDER, max_length=600)


class TvMediaSettings(BaseModel):
    tv_image: str = Field(default="", max_length=700_000)
    tv_youtube_url: str = Field(default="", max_length=2000)
    tv_video_source: Literal["youtube", "direct"] = "youtube"
    tv_display_mode: Literal["background", "split", "fullscreen"] = "background"
    tv_video_enabled: bool = True
    tv_receipt_duration: int = Field(default=8, ge=3, le=30)
    tv_music_enabled: bool = False
    tv_music_volume: int = Field(default=40, ge=0, le=100)
    tv_music_url: str = Field(default="", max_length=2000)
    tv_music_filename: str = Field(default="", max_length=255)


class TvDisplaySettings(TvMediaSettings):
    # Only non-sensitive mill identity and TV media fields are exposed publicly.
    mill_name: str = ""
    mill_address: str = ""
    mill_phone: str = ""


class SmsStatus(BaseModel):
    mode: Literal["simulated", "live"]
    enabled: bool


class SmsLog(BaseModel):
    id: str
    load_id: str
    code: str
    client_name: str
    phone: str
    kind: Literal["arrival", "ready", "reminder", "test"]
    message: str
    status: Literal["simulated", "sent", "failed", "disabled"]
    to_number: Optional[str] = None
    error: Optional[str] = None
    created_at: datetime


class WorkerRow(BaseModel):
    day: str
    username: str
    full_name: str
    loads: int
    olive_kg: float
    oil_kg: float
    revenue: float


class WorkerReport(BaseModel):
    start: str
    end: str
    rows: list[WorkerRow]
    totals: list[WorkerRow]


class ReportRow(BaseModel):
    period: str
    loads: int
    olive_kg: float
    oil_kg: float
    revenue: float


class RevenueReport(BaseModel):
    period: Literal["daily", "monthly"]
    start: str
    end: str
    rows: list[ReportRow]
    total: ReportRow


class ClientUpdate(BaseModel):
    client_name: str = Field(min_length=2, max_length=120)
    phone: str = Field(min_length=4, max_length=30)


class ClientDeleteResult(BaseModel):
    deleted: int
    deactivated: bool = False
    loads_retained: int = 0


class ClientSummary(BaseModel):
    phone: str
    client_name: str
    loads_count: int
    olive_kg: float
    oil_kg: float
    last_visit: datetime
    amount: Optional[float] = None
    active: bool = True


class ClientHistory(BaseModel):
    phone: str
    client_name: str
    loads_count: int
    olive_kg: float
    oil_kg: float
    avg_yield: Optional[float] = None
    amount: Optional[float] = None
    loads: list[Load]
    active: bool = True


class Certificate(BaseModel):
    analysis: LabAnalysis
    load: Optional[Load] = None
    mill: MillInfo


class TvItem(BaseModel):
    id: str
    code: Optional[str] = None  # None when the number is hidden on the TV
    finished_at: datetime


class TvArrival(BaseModel):
    id: str
    code: str
    created_at: datetime


class TvBoard(BaseModel):
    today: str
    items: list[TvItem]
    arrivals: list[TvArrival] = Field(default_factory=list)
    sound_enabled: bool = False
    server_time: datetime


class TvAdminItem(BaseModel):
    id: str
    code: str
    finished_at: datetime
    hidden: bool
    removed: bool


class TvItemUpdate(BaseModel):
    hidden: Optional[bool] = None
    removed: Optional[bool] = None
