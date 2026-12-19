from celery import Celery

from . import config

celery = Celery("securellm", broker=config.REDIS_URL, backend=config.REDIS_URL, include=["app.tasks"])
celery.conf.update(
    task_serializer="json", accept_content=["json"], result_serializer="json",
    task_acks_late=True, worker_prefetch_multiplier=1, task_reject_on_worker_lost=True,
    result_expires=3600, broker_connection_retry_on_startup=True,
)
