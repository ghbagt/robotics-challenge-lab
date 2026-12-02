ARG PYTHON_IMAGE=python:3.12-slim
FROM ${PYTHON_IMAGE}
WORKDIR /work
COPY lab.py test_lab.py ./
COPY fixtures/ ./fixtures/
CMD ["python", "-B", "-m", "unittest", "-v"]
