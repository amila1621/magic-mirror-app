<?php

namespace Tests\Unit;

use Tests\TestCase;

class SimpleTest extends TestCase
{
    /**
     * Test basic PHP functionality
     */
    public function test_basic_php_functionality()
    {
        $this->assertTrue(true);
        $this->assertEquals(4, 2 + 2);
        $this->assertIsString('hello');
    }

    /**
     * Test array operations
     */
    public function test_array_operations()
    {
        $array = ['name' => 'John', 'age' => 30];
        
        $this->assertArrayHasKey('name', $array);
        $this->assertEquals('John', $array['name']);
        $this->assertCount(2, $array);
    }

    /**
     * Test string operations
     */
    public function test_string_operations()
    {
        $string = 'Fashion Insight App';
        
        $this->assertStringContainsString('Fashion', $string);
        $this->assertStringContainsString('Insight', $string);
        $this->assertEquals(19, strlen($string));
    }

    /**
     * Test JSON operations
     */
    public function test_json_operations()
    {
        $data = ['success' => true, 'message' => 'Test passed'];
        $json = json_encode($data);
        $decoded = json_decode($json, true);
        
        $this->assertIsString($json);
        $this->assertIsArray($decoded);
        $this->assertEquals($data, $decoded);
    }

    /**
     * Test validation logic
     */
    public function test_validation_logic()
    {
        // Test email validation
        $email = 'test@example.com';
        $this->assertTrue(filter_var($email, FILTER_VALIDATE_EMAIL) !== false);
        
        $invalidEmail = 'invalid-email';
        $this->assertFalse(filter_var($invalidEmail, FILTER_VALIDATE_EMAIL) !== false);
        
        // Test password length
        $password = 'password123';
        $this->assertTrue(strlen($password) >= 8);
        
        $shortPassword = '123';
        $this->assertFalse(strlen($shortPassword) >= 8);
    }

    /**
     * Test security helpers
     */
    public function test_security_helpers()
    {
        // Test password hashing
        $password = 'secret123';
        $hashedPassword = password_hash($password, PASSWORD_DEFAULT);
        
        $this->assertIsString($hashedPassword);
        $this->assertTrue(password_verify($password, $hashedPassword));
        $this->assertFalse(password_verify('wrong-password', $hashedPassword));
    }
}