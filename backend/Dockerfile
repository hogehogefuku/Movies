# syntax=docker/dockerfile:1

FROM maven:3.9-eclipse-temurin-21 AS builder

ARG BUILD_PROFILE=dev

WORKDIR /build

COPY pom.xml .
RUN mvn -B -q dependency:go-offline

COPY config ./config
COPY src ./src

RUN mvn -B package -DskipTests -P${BUILD_PROFILE}

FROM eclipse-temurin:21-jre-jammy

ENV TZ=Asia/Tokyo \
    JAVA_OPTS="-XX:MaxRAMPercentage=75.0"

RUN apt-get update \
    && apt-get install -y --no-install-recommends ffmpeg \
    && rm -rf /var/lib/apt/lists/* \
    && groupadd --system appuser \
    && useradd --system --gid appuser --create-home appuser

WORKDIR /app

RUN mkdir -p /app/data && chown -R appuser:appuser /app/data

COPY --from=builder --chown=appuser:appuser /build/target/backend-api-*.jar /app/app.jar

USER appuser

EXPOSE 8080

ENTRYPOINT ["sh", "-c", "exec java $JAVA_OPTS -jar /app/app.jar"]
