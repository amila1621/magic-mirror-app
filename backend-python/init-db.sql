-- Initialize Fashion Insight Database
-- This script runs when the PostgreSQL container starts up

-- Create the main database if it doesn't exist
SELECT 'CREATE DATABASE fashion_insight'
WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = 'fashion_insight')\gexec

-- Create the test database if it doesn't exist  
SELECT 'CREATE DATABASE fashion_insight_test'
WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = 'fashion_insight_test')\gexec

-- Connect to the main database
\c fashion_insight;

-- Enable required extensions
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- Create indexes for better performance (these will be created by Alembic, but adding for reference)
-- Note: Actual table creation is handled by Alembic migrations

-- Connect to the test database and set it up similarly
\c fashion_insight_test;

-- Enable required extensions for test database
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";